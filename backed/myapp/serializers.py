from decimal import Decimal
from uuid import uuid4

from django.contrib.auth import get_user_model, password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from .models import Category, ContactMessage, MenuItem, Order, OrderItem, Payment, Profile, Student

User = get_user_model()


class StudentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Student
        fields = '__all__'


class ContactSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContactMessage
        fields = '__all__'
        read_only_fields = ['id', 'created_at']


class RegisterSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False, min_length=8)

    def validate_email(self, value):
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return normalized

    def validate_password(self, value):
        try:
            password_validation.validate_password(value)
        except DjangoValidationError as issue:
            raise serializers.ValidationError(issue.messages) from issue
        return value

    @transaction.atomic
    def create(self, validated_data):
        email = validated_data["email"]
        user = User.objects.create_user(
            username=f"customer-{uuid4().hex}",
            email=email,
            password=validated_data["password"],
        )
        user.first_name = validated_data["name"].strip()
        user.save(update_fields=["first_name"])
        Profile.objects.create(user=user, role=Profile.Role.CUSTOMER)
        return user


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_email(self, value):
        return value.strip().lower()


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        min_length=8,
    )


class UserProfileSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    phone = serializers.SerializerMethodField()
    role = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "email", "name", "phone", "is_staff", "role"]
        read_only_fields = fields

    def get_name(self, user):
        return user.get_full_name() or user.get_username()

    def get_phone(self, user):
        profile, _ = Profile.objects.get_or_create(
            user=user,
            defaults={"role": Profile.Role.MANAGER if user.is_staff else Profile.Role.CUSTOMER},
        )
        return profile.phone

    def get_role(self, user):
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
        return profile.role


class UpdateProfileSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=24, allow_blank=True, required=False)

    def update(self, user, validated_data):
        if "name" in validated_data:
            user.first_name = validated_data["name"].strip()
            user.save(update_fields=["first_name"])
        profile, _ = Profile.objects.get_or_create(
            user=user,
            defaults={"role": Profile.Role.MANAGER if user.is_staff else Profile.Role.CUSTOMER},
        )
        profile.phone = validated_data.get("phone", profile.phone)
        profile.save(update_fields=["phone"])
        return user


class CreateStaffSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False, min_length=8)
    role = serializers.ChoiceField(
        choices=(Profile.Role.KITCHEN, Profile.Role.MANAGER),
        default=Profile.Role.KITCHEN,
    )

    def validate_email(self, value):
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return normalized

    def validate_password(self, value):
        try:
            password_validation.validate_password(value)
        except DjangoValidationError as issue:
            raise serializers.ValidationError(issue.messages) from issue
        return value

    @transaction.atomic
    def create(self, validated_data):
        role = validated_data["role"]
        user = User.objects.create_user(
            username=f"{role}-{uuid4().hex}",
            email=validated_data["email"],
            password=validated_data["password"],
            is_staff=True,
        )
        user.first_name = validated_data["name"].strip()
        user.save(update_fields=["first_name"])
        if role == Profile.Role.KITCHEN:
            from django.contrib.auth.models import Group

            kitchen_group, _ = Group.objects.get_or_create(name="kitchen")
            user.groups.add(kitchen_group)
        Profile.objects.create(user=user, role=role)
        return user


class StaffSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    role = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "name", "email", "is_active", "role"]
        read_only_fields = fields

    def get_name(self, user):
        return user.get_full_name() or user.get_username()

    def get_role(self, user):
        return "kitchen" if user.groups.filter(name="kitchen").exists() else "manager"


class MenuItemSerializer(serializers.ModelSerializer):
    category = serializers.CharField(source="category.name", max_length=80)
    image = serializers.SerializerMethodField()
    image_upload = serializers.ImageField(write_only=True, required=False, allow_null=True)

    class Meta:
        model = MenuItem
        fields = [
            "id",
            "name",
            "category",
            "price",
            "description",
            "image",
            "is_available",
            "created_at",
            "updated_at",
            "image_upload",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]
        extra_kwargs = {
            "price": {"min_value": Decimal("0.01")},
        }

    def get_image(self, menu_item):
        if not menu_item.image:
            return ""
        if str(menu_item.image.name).startswith(("http://", "https://", "data:")):
            return menu_item.image.name
        request = self.context.get("request")
        image_url = menu_item.image.url
        return request.build_absolute_uri(image_url) if request else image_url

    def validate_image_upload(self, value):
        if value and value.size > 700 * 1024:
            raise serializers.ValidationError("Dish images must be smaller than 700 KB.")
        return value

    def create(self, validated_data):
        category_data = validated_data.pop("category")
        category, _ = Category.objects.get_or_create(name=category_data["name"].strip())
        validated_data["category"] = category
        validated_data["image"] = validated_data.pop("image_upload", None) or ""
        return super().create(validated_data)

    def update(self, instance, validated_data):
        category_data = validated_data.pop("category", None)
        image_upload = validated_data.pop("image_upload", serializers.empty)
        if category_data is not None:
            category, _ = Category.objects.get_or_create(name=category_data["name"].strip())
            validated_data["category"] = category
        if image_upload is not serializers.empty and image_upload is not None:
            validated_data["image"] = image_upload
        return super().update(instance, validated_data)


class OrderItemSerializer(serializers.ModelSerializer):
    subtotal = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = OrderItem
        fields = ["id", "menu_item", "item_name", "unit_price", "quantity", "subtotal", "rating"]
        read_only_fields = fields


class CreateOrderItemSerializer(serializers.Serializer):
    menu_item = serializers.PrimaryKeyRelatedField(queryset=MenuItem.objects.all())
    quantity = serializers.IntegerField(min_value=1, max_value=99)

    def validate_menu_item(self, menu_item):
        if not menu_item.is_available:
            raise serializers.ValidationError(f"{menu_item.name} is not currently available.")
        return menu_item


class CreateOrderSerializer(serializers.Serializer):
    table_number = serializers.CharField(max_length=40)
    notes = serializers.CharField(max_length=240, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=24, required=False, allow_blank=True)
    items = CreateOrderItemSerializer(many=True, allow_empty=False)

    @transaction.atomic
    def create(self, validated_data):
        items = validated_data.pop("items")
        order = Order.objects.create(customer=self.context["request"].user, **validated_data)
        total = 0
        for item_data in items:
            menu_item = item_data["menu_item"]
            quantity = item_data["quantity"]
            OrderItem.objects.create(
                order=order,
                menu_item=menu_item,
                item_name=menu_item.name,
                unit_price=menu_item.price,
                quantity=quantity,
            )
            total += menu_item.price * quantity
        order.total = total
        order.save(update_fields=["total"])
        return order


class OrderSerializer(serializers.ModelSerializer):
    customer_name = serializers.SerializerMethodField()
    items = OrderItemSerializer(many=True, read_only=True)
    started_at = serializers.DateTimeField(read_only=True)
    preparing_at = serializers.DateTimeField(source="started_at", read_only=True)

    class Meta:
        model = Order
        fields = [
            "id",
            "customer",
            "customer_name",
            "table_number",
            "notes",
            "status",
            "payment_status",
            "phone",
            "total",
            "items",
            "created_at",
            "started_at",
            "preparing_at",
            "ready_at",
            "served_at",
        ]
        read_only_fields = fields

    def get_customer_name(self, order):
        return order.customer.get_full_name() or order.customer.get_username()


class PaymentSerializer(serializers.ModelSerializer):
    order_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = Payment
        fields = [
            "id",
            "order_id",
            "phone",
            "amount",
            "mpesa_receipt",
            "status",
            "checkout_request_id",
            "created_at",
        ]
        read_only_fields = fields


class MpesaStartSerializer(serializers.Serializer):
    order_id = serializers.IntegerField(min_value=1)
    phone = serializers.CharField(max_length=24)


class OrderStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Order.Status.choices)