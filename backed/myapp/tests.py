from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core import mail
from django.test import override_settings
from django.test import TestCase
from decimal import Decimal
from io import BytesIO
from unittest.mock import patch
from urllib.parse import urlsplit

from PIL import Image
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from .models import Category, MenuItem, Order, OrderItem, Payment, Profile

User = get_user_model()


class RestaurantApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.customer = User.objects.create_user(
            username="customer-one",
            email="customer@example.com",
            password="SecurePass123!",
        )
        self.other_customer = User.objects.create_user(
            username="customer-two",
            email="other@example.com",
            password="SecurePass123!",
        )
        breakfast, _ = Category.objects.get_or_create(name="Breakfast")
        self.menu_item = MenuItem.objects.create(
            name="Berry pancakes",
            category=breakfast,
            price="780.00",
        )

    def test_registration_login_and_me(self):
        response = self.client.post(
            "/api/register/",
            {"name": "New Customer", "email": "new@example.com", "password": "password"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)

        response = self.client.post(
            "/api/register/",
            {
                "name": "New Customer",
                "email": "new@example.com",
                "password": "SecurePass123!",
                "role": "manager",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["email"], "new@example.com")
        self.assertFalse(response.data["is_staff"])
        self.assertEqual(response.data["role"], Profile.Role.CUSTOMER)
        self.assertEqual(
            Profile.objects.get(user__email="new@example.com").role,
            Profile.Role.CUSTOMER,
        )
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)

        response = self.client.post(
            "/api/login/",
            {"email": "new@example.com", "password": "SecurePass123!"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        response = self.client.get("/api/me/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["email"], "new@example.com")

    @override_settings(
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        FRONTEND_BASE_URL="https://hotel.example",
    )
    def test_password_reset_uses_one_time_link_without_revealing_account_existence(self):
        existing_response = self.client.post(
            "/api/auth/password-reset/",
            {"email": self.customer.email},
            format="json",
        )
        unknown_response = self.client.post(
            "/api/auth/password-reset/",
            {"email": "unknown@example.com"},
            format="json",
        )
        self.assertEqual(existing_response.status_code, 200)
        self.assertEqual(existing_response.data, unknown_response.data)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, [self.customer.email])

        reset_url = mail.outbox[0].body.split(
            "Use this one-time link to choose a new password:\n",
            1,
        )[1].splitlines()[0]
        self.assertTrue(reset_url.startswith("https://hotel.example/reset-password/confirm/"))
        path_parts = urlsplit(reset_url).path.strip("/").split("/")
        uid, token = path_parts[-2:]
        new_password = "FreshStrongPass456!"
        response = self.client.post(
            "/api/auth/password-reset/confirm/",
            {"uid": uid, "token": token, "new_password": new_password},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.customer.refresh_from_db()
        self.assertTrue(self.customer.check_password(new_password))

        response = self.client.post(
            "/api/auth/password-reset/confirm/",
            {"uid": uid, "token": token, "new_password": "AnotherStrongPass789!"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_customer_order_uses_database_price_and_lists_only_own_orders(self):
        self.client.force_authenticate(self.customer)
        response = self.client.post(
            "/api/orders/",
            {
                "table_number": "12",
                "notes": "No onions",
                "total": "0.01",
                "items": [
                    {
                        "menu_item": self.menu_item.id,
                        "quantity": 2,
                        "unit_price": "0.01",
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["total"], "1560.00")
        self.assertEqual(response.data["items"][0]["unit_price"], "780.00")
        self.assertEqual(response.data["notes"], "No onions")
        self.assertEqual(OrderItem.objects.get(order_id=response.data["id"]).unit_price, Decimal("780.00"))

        Order.objects.create(customer=self.other_customer, table_number="4")
        response = self.client.get("/api/orders/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["customer"], self.customer.id)

    def test_customer_cannot_order_unavailable_menu_item(self):
        self.menu_item.is_available = False
        self.menu_item.save(update_fields=["is_available"])
        response = self.client.get("/api/menu/")
        self.assertEqual(response.status_code, 200)
        returned_ids = {item["id"] for item in response.data}
        self.assertNotIn(self.menu_item.id, returned_ids)
        self.assertEqual(len(returned_ids), MenuItem.objects.filter(is_available=True).count())

        self.client.force_authenticate(self.customer)
        response = self.client.post(
            "/api/orders/",
            {
                "table_number": "12",
                "items": [{"menu_item": self.menu_item.id, "quantity": 1}],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(Order.objects.count(), 0)

    def test_set_status_requires_staff(self):
        order = Order.objects.create(customer=self.customer, table_number="12")
        response = self.client.post(
            f"/api/orders/{order.id}/set_status/",
            {"status": Order.Status.PREPARING},
            format="json",
        )
        self.assertEqual(response.status_code, 401)

        self.client.force_authenticate(self.customer)
        response = self.client.post(
            f"/api/orders/{order.id}/set_status/",
            {"status": Order.Status.PREPARING},
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.RECEIVED)

        staff_user = User.objects.create_user(
            username="chef-one",
            email="chef@example.com",
            password="SecurePass123!",
            is_staff=True,
        )
        self.client.force_authenticate(staff_user)
        response = self.client.post(
            f"/api/orders/{order.id}/set_status/",
            {"status": Order.Status.PREPARING},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.PREPARING)
        self.assertIsNotNone(order.started_at)

    def test_menu_is_public_and_menu_changes_require_staff(self):
        response = self.client.get("/api/menu/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 12)

        response = self.client.post(
            "/api/menu/",
            {"name": "Tea", "category": "Drinks", "price": "120.00"},
            format="json",
        )
        self.assertEqual(response.status_code, 401)

        staff_user = User.objects.create_user(
            username="manager-one",
            email="manager@example.com",
            password="SecurePass123!",
            is_staff=True,
        )
        self.client.force_authenticate(staff_user)
        response = self.client.post(
            "/api/menu/",
            {"name": "Tea", "category": "Drinks", "price": "120.00"},
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(MenuItem.objects.count(), 13)

    def test_customer_can_update_profile_cancel_received_order_and_request_demo_payment(self):
        self.client.force_authenticate(self.customer)
        response = self.client.patch(
            "/api/me/",
            {"name": "Customer One", "phone": "0712345678"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["phone"], "0712345678")

        order = Order.objects.create(customer=self.customer, table_number="12")
        response = self.client.post(f"/api/orders/{order.id}/cancel/", {}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], Order.Status.CANCELLED)

        payment_order = Order.objects.create(customer=self.customer, table_number="12")
        response = self.client.post(
            f"/api/orders/{payment_order.id}/payment/",
            {"phone": "0712345678"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["payment_status"], Order.PaymentStatus.AWAITING)
        self.assertEqual(response.data["phone"], "0712345678")
        payment = Payment.objects.get(order=payment_order)
        self.assertEqual(payment.amount, payment_order.total)
        self.assertEqual(payment.status, Payment.Status.PENDING)

    def test_customer_can_rate_only_their_served_order_item(self):
        order = Order.objects.create(
            customer=self.customer,
            table_number="12",
            status=Order.Status.SERVED,
        )
        item = OrderItem.objects.create(
            order=order,
            menu_item=self.menu_item,
            item_name=self.menu_item.name,
            unit_price=self.menu_item.price,
            quantity=1,
        )
        self.client.force_authenticate(self.customer)
        response = self.client.post(
            f"/api/orders/{order.id}/items/{item.id}/rating/",
            {"rating": 5},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        item.refresh_from_db()
        self.assertEqual(item.rating, 5)

        other_order = Order.objects.create(customer=self.other_customer, table_number="3")
        response = self.client.post(
            f"/api/orders/{other_order.id}/items/{item.id}/rating/",
            {"rating": 4},
            format="json",
        )
        self.assertEqual(response.status_code, 404)

    def test_manager_can_create_and_deactivate_kitchen_accounts(self):
        manager = User.objects.create_user(
            username="manager-two",
            email="manager2@example.com",
            password="SecurePass123!",
            is_staff=True,
        )
        self.client.force_authenticate(manager)
        response = self.client.post(
            "/api/staff/",
            {
                "name": "Kitchen Staff",
                "email": "chef2@example.com",
                "password": "StrongPass123!",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        chef_id = response.data["id"]
        self.assertEqual(response.data["role"], "kitchen")
        self.assertEqual(Profile.objects.get(user_id=chef_id).role, Profile.Role.KITCHEN)

        response = self.client.post(
            "/api/staff/",
            {
                "name": "Assistant Manager",
                "email": "assistant-manager@example.com",
                "password": "StrongPass123!",
                "role": "manager",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        manager_id = response.data["id"]
        self.assertEqual(response.data["role"], "manager")
        self.assertEqual(Profile.objects.get(user_id=manager_id).role, Profile.Role.MANAGER)
        self.assertEqual(
            {staff["role"] for staff in self.client.get("/api/staff/").data},
            {"kitchen", "manager"},
        )

        response = self.client.patch(
            f"/api/staff/{chef_id}/",
            {"is_active": False},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["is_active"])

        self.client.force_authenticate(User.objects.get(pk=chef_id))
        response = self.client.post(
            "/api/menu/",
            {"name": "Soup", "category": "Lunch", "price": "250.00"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_customer_cannot_create_staff_accounts(self):
        self.client.force_authenticate(self.customer)
        response = self.client.post(
            "/api/staff/",
            {
                "name": "Unauthorized Manager",
                "email": "unauthorized-manager@example.com",
                "password": "StrongPass123!",
                "role": "manager",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        self.assertFalse(User.objects.filter(email="unauthorized-manager@example.com").exists())

    def test_manager_can_upload_menu_photo_and_api_keeps_category_name_shape(self):
        manager = User.objects.create_user(
            username="manager-photo",
            email="photo-manager@example.com",
            password="SecurePass123!",
            is_staff=True,
        )
        image_buffer = BytesIO()
        Image.new("RGB", (2, 2), color="green").save(image_buffer, format="PNG")
        image = SimpleUploadedFile("dish.png", image_buffer.getvalue(), content_type="image/png")
        self.client.force_authenticate(manager)
        response = self.client.post(
            "/api/menu/",
            {
                "name": "Garden salad",
                "category": "Lunch",
                "price": "520.00",
                "description": "Fresh greens",
                "image_upload": image,
            },
            format="multipart",
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["category"], "Lunch")
        self.assertIn("/media/menu/", response.data["image"])
        self.assertEqual(MenuItem.objects.get(pk=response.data["id"]).category.name, "Lunch")

    def test_manager_and_kitchen_can_toggle_availability_but_customers_cannot(self):
        manager = User.objects.create_user(
            username="manager-toggle",
            email="toggle-manager@example.com",
            password="SecurePass123!",
            is_staff=True,
        )
        self.client.force_authenticate(manager)
        response = self.client.post(f"/api/menu/{self.menu_item.id}/toggle/", {}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["is_available"])
        response = self.client.get("/api/menu/")
        self.assertNotIn(self.menu_item.id, {item["id"] for item in response.data})
        response = self.client.get("/api/menu/?include_unavailable=true")
        self.assertEqual(len(response.data), MenuItem.objects.count())

        chef = User.objects.create_user(
            username="chef-toggle",
            email="toggle-chef@example.com",
            password="SecurePass123!",
            is_staff=True,
        )
        kitchen_group, _ = Group.objects.get_or_create(name="kitchen")
        chef.groups.add(kitchen_group)
        self.client.force_authenticate(chef)
        response = self.client.post(f"/api/menu/{self.menu_item.id}/toggle/", {}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["is_available"])

        self.client.force_authenticate(self.customer)
        response = self.client.post(f"/api/menu/{self.menu_item.id}/toggle/", {}, format="json")
        self.assertEqual(response.status_code, 403)

    @override_settings(MPESA_CALLBACK_TOKEN="callback-secret")
    def test_safaricom_callback_marks_matching_payment_paid_once(self):
        order = Order.objects.create(
            customer=self.customer,
            table_number="12",
            total=Decimal("780.00"),
            payment_status=Order.PaymentStatus.AWAITING,
        )
        payment = Payment.objects.create(
            order=order,
            phone="254712345678",
            amount=Decimal("780.00"),
            checkout_request_id="ws_CO_test_001",
        )
        callback = {
            "Body": {
                "stkCallback": {
                    "CheckoutRequestID": payment.checkout_request_id,
                    "ResultCode": 0,
                    "CallbackMetadata": {
                        "Item": [
                            {"Name": "Amount", "Value": 780},
                            {"Name": "MpesaReceiptNumber", "Value": "QGH123ABC"},
                        ]
                    },
                }
            }
        }
        response = self.client.post(
            "/api/payments/callback/?token=callback-secret",
            callback,
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        payment.refresh_from_db()
        order.refresh_from_db()
        self.assertEqual(payment.status, Payment.Status.PAID)
        self.assertEqual(payment.mpesa_receipt, "QGH123ABC")
        self.assertEqual(order.payment_status, Order.PaymentStatus.PAID)

        response = self.client.post(
            "/api/payments/callback/?token=wrong",
            callback,
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    @override_settings(
        MPESA_CONSUMER_KEY="",
        MPESA_CONSUMER_SECRET="",
        MPESA_SHORTCODE="",
        MPESA_PASSKEY="",
        MPESA_CALLBACK_URL="",
        MPESA_CALLBACK_TOKEN="",
    )
    def test_mpesa_start_reports_missing_configuration_instead_of_faking_payment(self):
        order = Order.objects.create(
            customer=self.customer,
            table_number="12",
            total=Decimal("780.00"),
        )
        self.client.force_authenticate(self.customer)
        response = self.client.post(
            "/api/payments/mpesa/",
            {"order_id": order.id, "phone": "0712345678"},
            format="json",
        )
        self.assertEqual(response.status_code, 503)
        order.refresh_from_db()
        self.assertEqual(order.payment_status, Order.PaymentStatus.UNPAID)
        self.assertEqual(Payment.objects.filter(order=order).count(), 0)

    @override_settings(
        MPESA_CONSUMER_KEY="consumer-key",
        MPESA_CONSUMER_SECRET="consumer-secret",
        MPESA_SHORTCODE="123456",
        MPESA_PASSKEY="passkey",
        MPESA_CALLBACK_URL="https://example.test/api/payments/callback/",
        MPESA_CALLBACK_TOKEN="callback-secret",
    )
    @patch("myapp.views.start_stk_push")
    @patch("myapp.views.get_access_token", return_value="test-access-token")
    def test_mpesa_start_creates_pending_payment_when_daraja_accepts_request(
        self, _access_token, start_stk_push
    ):
        start_stk_push.return_value = {
            "ResponseCode": "0",
            "CheckoutRequestID": "ws_CO_test_002",
        }
        order = Order.objects.create(
            customer=self.customer,
            table_number="12",
            total=Decimal("780.00"),
        )
        self.client.force_authenticate(self.customer)
        response = self.client.post(
            "/api/payments/mpesa/",
            {"order_id": order.id, "phone": "0712345678"},
            format="json",
        )
        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.data["payment"]["checkout_request_id"], "ws_CO_test_002")
        self.assertEqual(response.data["payment"]["phone"], "254712345678")
        order.refresh_from_db()
        self.assertEqual(order.payment_status, Order.PaymentStatus.AWAITING)
        start_stk_push.assert_called_once()

    def test_manager_stats_and_sales_csv_are_role_protected(self):
        manager = User.objects.create_user(
            username="manager-stats",
            email="stats-manager@example.com",
            password="SecurePass123!",
            is_staff=True,
        )
        self.client.force_authenticate(manager)
        response = self.client.get("/api/stats/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("orders_today", response.data)
        self.assertIn("sales_last_7_days", response.data)
        response = self.client.get("/api/reports/sales.csv")
        self.assertEqual(response.status_code, 200)
        self.assertIn("text/csv", response["Content-Type"])

        self.client.force_authenticate(self.customer)
        self.assertEqual(self.client.get("/api/stats/").status_code, 403)
        self.assertEqual(self.client.get("/api/reports/sales.csv").status_code, 403)
