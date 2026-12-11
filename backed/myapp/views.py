import binascii
import csv
import hmac
import logging
import re
from smtplib import SMTPException
from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.contrib.auth import password_validation
from django.contrib.auth.tokens import default_token_generator
from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import transaction
from django.db.models import Avg, DurationField, ExpressionWrapper, F, Sum
from django.db.models.functions import TruncDate
from django.http import HttpResponse
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.utils import timezone
from rest_framework import generics, serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, BasePermission, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .models import ContactMessage, MenuItem, Order, OrderItem, Payment, Profile, Student
from .mpesa import MpesaError, get_access_token, start_stk_push
from .serializers import (
    ContactSerializer,
    CreateStaffSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    CreateOrderSerializer,
    MenuItemSerializer,
    MpesaStartSerializer,
    OrderSerializer,
    OrderStatusSerializer,
    PaymentSerializer,
    RegisterSerializer,
    StaffSerializer,
    StudentSerializer,
    UpdateProfileSerializer,
    UserProfileSerializer,
)

logger = logging.getLogger(__name__)


class EmailTokenObtainPairSerializer(TokenObtainPairSerializer):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields.pop(self.username_field, None)
        self.fields["email"] = serializers.EmailField()

    def validate(self, attrs):
        email = attrs.get("email", "").strip().lower()
        password = attrs.get("password", "")
        user = get_user_model().objects.filter(email__iexact=email).first()
        if user is None or not user.check_password(password) or not user.is_active:
            from rest_framework_simplejwt.exceptions import AuthenticationFailed

            raise AuthenticationFailed("Invalid email or password.")
        refresh = self.get_token(user)
        return {
            "refresh": str(refresh),
            "access": str(refresh.access_token),
        }


class EmailTokenObtainPairView(TokenObtainPairView):
    serializer_class = EmailTokenObtainPairSerializer


class RegisterView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        refresh = RefreshToken.for_user(user)
        profile = UserProfileSerializer(user).data
        return Response(
            {**profile, "refresh": str(refresh), "access": str(refresh.access_token)},
            status=status.HTTP_201_CREATED,
        )


class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_reset"

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]
        user_model = get_user_model()
        user = next(
            (
                candidate
                for candidate in user_model._default_manager.filter(
                    email__iexact=email,
                    is_active=True,
                ).order_by("pk")
                if candidate.has_usable_password()
            ),
            None,
        )
        if user is not None:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            reset_url = (
                f"{settings.FRONTEND_BASE_URL}/reset-password/confirm/{uid}/{token}"
            )
            message = (
                f"Hello {user.get_full_name() or 'there'},\n\n"
                "We received a request to reset your Heaven Hotel password. "
                f"Use this one-time link to choose a new password:\n{reset_url}\n\n"
                "If you did not request a password reset, you can ignore this email."
            )
            try:
                send_mail(
                    "Reset your Heaven Hotel password",
                    message,
                    settings.DEFAULT_FROM_EMAIL,
                    [user.email],
                    fail_silently=False,
                )
            except (SMTPException, OSError, TimeoutError):
                logger.exception("Password reset email delivery failed.")

        return Response(
            {
                "detail": (
                    "If an account exists for that email, a password reset link "
                    "will be sent."
                )
            },
            status=status.HTTP_200_OK,
        )


class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        uid = serializer.validated_data["uid"]
        token = serializer.validated_data["token"]
        user_model = get_user_model()
        try:
            user_id = force_str(urlsafe_base64_decode(uid))
            user = user_model._default_manager.get(pk=user_id, is_active=True)
        except (
            binascii.Error,
            OverflowError,
            TypeError,
            UnicodeDecodeError,
            ValueError,
            user_model.DoesNotExist,
        ):
            user = None

        if user is None or not default_token_generator.check_token(user, token):
            return Response(
                {"detail": "This password reset link is invalid or has expired."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        password = serializer.validated_data["new_password"]
        try:
            password_validation.validate_password(password, user)
        except DjangoValidationError as issue:
            return Response({"new_password": issue.messages}, status=status.HTTP_400_BAD_REQUEST)

        user.set_password(password)
        user.save(update_fields=["password"])
        return Response(
            {"detail": "Password reset complete. You can now sign in."},
            status=status.HTTP_200_OK,
        )


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserProfileSerializer(request.user).data)

    def patch(self, request):
        serializer = UpdateProfileSerializer(
            request.user, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserProfileSerializer(user).data)


def is_manager(user):
    if user.is_superuser:
        return True
    profile, _ = Profile.objects.get_or_create(
        user=user,
        defaults={
            "role": (
                Profile.Role.KITCHEN
                if user.is_staff and user.groups.filter(name="kitchen").exists()
                else Profile.Role.MANAGER if user.is_staff else Profile.Role.CUSTOMER
            )
        },
    )
    return user.is_staff and profile.role == Profile.Role.MANAGER


def is_kitchen_or_manager(user):
    if not user.is_staff:
        return False
    profile, _ = Profile.objects.get_or_create(
        user=user,
        defaults={
            "role": (
                Profile.Role.KITCHEN
                if user.groups.filter(name="kitchen").exists()
                else Profile.Role.MANAGER
            )
        },
    )
    return profile.role in (Profile.Role.KITCHEN, Profile.Role.MANAGER)


def is_customer(user):
    if user.is_staff:
        return False
    profile, _ = Profile.objects.get_or_create(
        user=user,
        defaults={"role": Profile.Role.CUSTOMER},
    )
    return profile.role == Profile.Role.CUSTOMER


class IsManager(BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and is_manager(request.user)


class IsKitchenOrManager(BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and is_kitchen_or_manager(request.user)


class IsCustomer(BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and is_customer(request.user)


class StaffListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not is_manager(request.user):
            return Response({"detail": "Manager access required."}, status=status.HTTP_403_FORBIDDEN)
        staff = get_user_model().objects.filter(is_staff=True, is_superuser=False)
        return Response(StaffSerializer(staff.order_by("first_name", "email"), many=True).data)

    def post(self, request):
        if not is_manager(request.user):
            return Response({"detail": "Manager access required."}, status=status.HTTP_403_FORBIDDEN)
        serializer = CreateStaffSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(StaffSerializer(user).data, status=status.HTTP_201_CREATED)


class StaffDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):
        if not is_manager(request.user):
            return Response({"detail": "Manager access required."}, status=status.HTTP_403_FORBIDDEN)
        kitchen_group = Group.objects.filter(name="kitchen").first()
        filters = {"pk": pk, "is_staff": True}
        if kitchen_group:
            filters["groups"] = kitchen_group
        try:
            staff_user = get_user_model().objects.get(**filters)
        except get_user_model().DoesNotExist:
            return Response({"detail": "Chef account not found."}, status=status.HTTP_404_NOT_FOUND)

        is_active = serializers.BooleanField().run_validation(request.data.get("is_active"))
        staff_user.is_active = is_active
        staff_user.save(update_fields=["is_active"])
        return Response(StaffSerializer(staff_user).data)


class MenuItemListCreateView(generics.ListCreateAPIView):
    queryset = MenuItem.objects.select_related("category").all()
    serializer_class = MenuItemSerializer

    def get_queryset(self):
        queryset = MenuItem.objects.select_related("category").all()
        include_unavailable = (
            self.request.query_params.get("include_unavailable") == "true"
            and self.request.user.is_authenticated
            and self.request.user.is_staff
        )
        return queryset if include_unavailable else queryset.filter(is_available=True)

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsManager()]
        return [AllowAny()]


class MenuItemDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = MenuItem.objects.select_related("category").all()
    serializer_class = MenuItemSerializer

    def get_permissions(self):
        if self.request.method == "GET":
            return [AllowAny()]
        return [IsManager()]


class MenuItemToggleView(APIView):
    permission_classes = [IsKitchenOrManager]

    def post(self, request, pk):
        try:
            with transaction.atomic():
                item = MenuItem.objects.select_for_update().select_related("category").get(pk=pk)
                item.is_available = not item.is_available
                item.save(update_fields=["is_available", "updated_at"])
        except MenuItem.DoesNotExist:
            return Response({"detail": "Menu item not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(MenuItemSerializer(item, context={"request": request}).data)


class OrderListCreateView(generics.ListCreateAPIView):
    def get_permissions(self):
        if self.request.method == "POST":
            return [IsCustomer()]
        return [IsAuthenticated()]

    def get_queryset(self):
        queryset = Order.objects.prefetch_related("items", "customer")
        if is_kitchen_or_manager(self.request.user):
            return queryset
        return queryset.filter(customer=self.request.user)

    def get_serializer_class(self):
        if self.request.method == "POST":
            return CreateOrderSerializer
        return OrderSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order = serializer.save()
        return Response(OrderSerializer(order).data, status=status.HTTP_201_CREATED)


class OrderSetStatusView(APIView):
    permission_classes = [IsKitchenOrManager]

    def post(self, request, pk):
        serializer = OrderStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            order = Order.objects.get(pk=pk)
        except Order.DoesNotExist:
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        new_status = serializer.validated_data["status"]
        now = timezone.now()
        order.status = new_status
        if new_status == Order.Status.PREPARING and order.started_at is None:
            order.started_at = now
        elif new_status == Order.Status.READY:
            order.ready_at = now
        elif new_status == Order.Status.SERVED:
            order.served_at = now
        order.save(update_fields=["status", "started_at", "ready_at", "served_at"])
        return Response(OrderSerializer(order).data)


class CustomerOrderActionView(APIView):
    permission_classes = [IsCustomer]

    def get_customer_order(self, request, pk):
        try:
            return Order.objects.get(pk=pk, customer=request.user)
        except Order.DoesNotExist:
            return None

    def post(self, request, pk, action):
        order = self.get_customer_order(request, pk)
        if order is None:
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        if action == "cancel":
            if order.status != Order.Status.RECEIVED:
                return Response(
                    {"detail": "Only received orders can be cancelled."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            order.status = Order.Status.CANCELLED
            order.save(update_fields=["status"])
        elif action == "payment":
            phone = serializers.CharField(max_length=24).run_validation(
                request.data.get("phone", "")
            )
            if order.payment_status != Order.PaymentStatus.UNPAID:
                return Response(
                    {"detail": "This order is not awaiting a new payment."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            with transaction.atomic():
                order.phone = phone
                order.payment_status = Order.PaymentStatus.AWAITING
                order.save(update_fields=["phone", "payment_status"])
                Payment.objects.create(order=order, phone=phone, amount=order.total)
        else:
            return Response({"detail": "Unsupported order action."}, status=status.HTTP_404_NOT_FOUND)
        return Response(OrderSerializer(order).data)


class PaymentListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not is_manager(request.user):
            return Response({"detail": "Manager access required."}, status=status.HTTP_403_FORBIDDEN)
        payments = Payment.objects.select_related("order").all()
        return Response(PaymentSerializer(payments, many=True).data)


class MpesaStartView(APIView):
    permission_classes = [IsCustomer]

    def post(self, request):
        data = MpesaStartSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            order = Order.objects.get(pk=data.validated_data["order_id"], customer=request.user)
        except Order.DoesNotExist:
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        if order.status == Order.Status.CANCELLED:
            return Response({"detail": "Cancelled orders cannot be paid."}, status=status.HTTP_400_BAD_REQUEST)
        if order.payment_status != Order.PaymentStatus.UNPAID:
            return Response({"detail": "This order already has a payment request."}, status=status.HTTP_400_BAD_REQUEST)

        amount = Decimal(order.total)
        if amount <= 0 or amount != amount.to_integral_value():
            return Response(
                {"detail": "M-Pesa STK payments require an order total in whole KSh."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        phone = re.sub(r"\D", "", data.validated_data["phone"])
        if phone.startswith("0"):
            phone = f"254{phone[1:]}"
        elif len(phone) == 9 and phone[0] in "17":
            phone = f"254{phone}"
        if not re.fullmatch(r"254[17]\d{8}", phone):
            return Response({"phone": ["Enter a valid Kenyan mobile number."]}, status=status.HTTP_400_BAD_REQUEST)

        try:
            access_token = get_access_token()
        except MpesaError as issue:
            return Response({"detail": str(issue)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        payment = Payment.objects.create(order=order, phone=phone, amount=amount)
        try:
            result = start_stk_push(
                access_token=access_token,
                order=order,
                phone=phone,
                amount=amount,
            )
        except MpesaError as issue:
            payment.status = Payment.Status.FAILED
            payment.save(update_fields=["status", "updated_at"])
            return Response({"detail": str(issue)}, status=status.HTTP_502_BAD_GATEWAY)

        with transaction.atomic():
            payment.checkout_request_id = result["CheckoutRequestID"]
            payment.save(update_fields=["checkout_request_id", "updated_at"])
            order.phone = phone
            order.payment_status = Order.PaymentStatus.AWAITING
            order.save(update_fields=["phone", "payment_status"])
        return Response(
            {
                "order": OrderSerializer(order).data,
                "payment": PaymentSerializer(payment).data,
            },
            status=status.HTTP_202_ACCEPTED,
        )


class MpesaCallbackView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        configured_token = getattr(settings, "MPESA_CALLBACK_TOKEN", "")
        received_token = request.query_params.get("token", "")
        if not configured_token or not hmac.compare_digest(received_token, configured_token):
            return Response({"detail": "Unauthorized callback."}, status=status.HTTP_403_FORBIDDEN)

        body = request.data.get("Body") if isinstance(request.data, dict) else None
        callback = body.get("stkCallback") if isinstance(body, dict) else None
        if not isinstance(callback, dict):
            return Response({"detail": "Invalid callback payload."}, status=status.HTTP_400_BAD_REQUEST)
        checkout_request_id = callback.get("CheckoutRequestID")
        try:
            result_code = int(callback["ResultCode"])
        except (KeyError, TypeError, ValueError):
            return Response({"detail": "Invalid callback payload."}, status=status.HTTP_400_BAD_REQUEST)
        if not checkout_request_id:
            return Response({"detail": "Invalid callback payload."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            with transaction.atomic():
                payment = Payment.objects.select_for_update().select_related("order").get(
                    checkout_request_id=checkout_request_id
                )
                if payment.status == Payment.Status.PAID:
                    return Response({"ResultCode": 0, "ResultDesc": "Accepted"})
                if result_code == 0:
                    callback_metadata = callback.get("CallbackMetadata")
                    items = callback_metadata.get("Item", []) if isinstance(callback_metadata, dict) else []
                    if not isinstance(items, list) or any(not isinstance(entry, dict) for entry in items):
                        return Response(
                            {"detail": "Invalid callback metadata."},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    metadata = {entry.get("Name"): entry.get("Value") for entry in items}
                    receipt = metadata.get("MpesaReceiptNumber")
                    callback_amount = metadata.get("Amount")
                    try:
                        matched_amount = Decimal(str(callback_amount)) == payment.amount
                    except (InvalidOperation, TypeError):
                        matched_amount = False
                    if not receipt or not matched_amount:
                        return Response(
                            {"detail": "Payment callback amount or receipt did not match."},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    payment.status = Payment.Status.PAID
                    payment.mpesa_receipt = str(receipt)[:32]
                    payment.save(update_fields=["status", "mpesa_receipt", "updated_at"])
                    payment.order.payment_status = Order.PaymentStatus.PAID
                    payment.order.save(update_fields=["payment_status"])
                else:
                    payment.status = Payment.Status.FAILED
                    payment.save(update_fields=["status", "updated_at"])
                    payment.order.payment_status = Order.PaymentStatus.UNPAID
                    payment.order.save(update_fields=["payment_status"])
        except Payment.DoesNotExist:
            return Response({"detail": "Payment request not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"ResultCode": 0, "ResultDesc": "Accepted"})


class ManagerStatsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not is_manager(request.user):
            return Response({"detail": "Manager access required."}, status=status.HTTP_403_FORBIDDEN)
        today = timezone.localdate()
        first_day = today - timedelta(days=6)
        orders = Order.objects.all()
        revenue_orders = orders.exclude(status=Order.Status.CANCELLED)
        today_orders = orders.filter(created_at__date=today)
        sales_today = revenue_orders.filter(created_at__date=today).aggregate(total=Sum("total"))["total"] or Decimal("0")
        pending = orders.filter(status__in=[
            Order.Status.RECEIVED,
            Order.Status.PREPARING,
            Order.Status.READY,
        ]).count()
        average_duration = (
            revenue_orders.filter(started_at__isnull=False, ready_at__isnull=False)
            .aggregate(
                average=Avg(ExpressionWrapper(F("ready_at") - F("started_at"), output_field=DurationField()))
            )["average"]
        )
        daily_sales = (
            revenue_orders.filter(created_at__date__gte=first_day, created_at__date__lte=today)
            .annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(total=Sum("total"))
            .order_by("day")
        )
        top_dishes = (
            OrderItem.objects.filter(
                order__created_at__date__gte=first_day,
                order__created_at__date__lte=today,
            )
            .exclude(order__status=Order.Status.CANCELLED)
            .values("item_name")
            .annotate(quantity=Sum("quantity"))
            .order_by("-quantity", "item_name")[:5]
        )
        return Response({
            "orders_today": today_orders.count(),
            "sales_today": sales_today,
            "pending_orders": pending,
            "average_prep_minutes": (
                round(average_duration.total_seconds() / 60, 2)
                if average_duration is not None
                else None
            ),
            "sales_last_7_days": [
                {"date": entry["day"], "total": entry["total"]}
                for entry in daily_sales
            ],
            "top_dishes": list(top_dishes),
        })


class SalesCsvView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not is_manager(request.user):
            return Response({"detail": "Manager access required."}, status=status.HTTP_403_FORBIDDEN)
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = 'attachment; filename="heaven-hotel-sales.csv"'
        response.write("\ufeff")
        writer = csv.writer(response)
        writer.writerow([
            "Date", "Order ID", "Table", "Customer", "Items", "Total KSh",
            "Order status", "Payment status", "M-Pesa phone", "Notes",
        ])
        orders = Order.objects.select_related("customer").prefetch_related("items")
        for order in orders:
            values = [
                timezone.localtime(order.created_at).isoformat(),
                order.pk,
                order.table_number,
                order.customer.get_full_name() or order.customer.get_username(),
                "; ".join(f"{item.quantity} x {item.item_name}" for item in order.items.all()),
                order.total,
                order.status,
                order.payment_status,
                order.phone,
                order.notes,
            ]
            writer.writerow([
                f"'{value}" if str(value).startswith(("=", "+", "-", "@")) else value
                for value in values
            ])
        return response


class OrderItemRatingView(APIView):
    permission_classes = [IsCustomer]

    def post(self, request, pk, item_pk):
        try:
            item = OrderItem.objects.select_related("order").get(
                pk=item_pk, order_id=pk, order__customer=request.user
            )
        except OrderItem.DoesNotExist:
            return Response({"detail": "Order item not found."}, status=status.HTTP_404_NOT_FOUND)
        if item.order.status != Order.Status.SERVED:
            return Response(
                {"detail": "Dishes can only be rated after an order is served."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        rating = serializers.IntegerField(min_value=1, max_value=5).run_validation(
            request.data.get("rating")
        )
        item.rating = rating
        item.save(update_fields=["rating"])
        return Response({"id": item.id, "rating": item.rating})


@api_view(["GET", "POST"])
def student_list(request):
    if request.method == "GET":
        serializer = StudentSerializer(Student.objects.all(), many=True)
        return Response(serializer.data)

    serializer = StudentSerializer(data=request.data)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(["POST"])
@permission_classes([AllowAny])
def contact_message(request):
    serializer = ContactSerializer(data=request.data)
    if serializer.is_valid():
        serializer.save()
        return Response(
            {
                "message": "Message submitted successfully!",
                "data": serializer.data,
            },
            status=status.HTTP_201_CREATED,
        )
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
