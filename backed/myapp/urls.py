from django.urls import path
from . import views

urlpatterns = [
    path("register/", views.RegisterView.as_view(), name="api-register"),
    path("login/", views.EmailTokenObtainPairView.as_view(), name="api-login"),
    path("auth/register/", views.RegisterView.as_view(), name="register"),
    path("auth/token/", views.EmailTokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("auth/token/refresh/", views.TokenRefreshView.as_view(), name="token_refresh"),
    path("auth/password-reset/", views.PasswordResetRequestView.as_view(), name="password-reset-request"),
    path("auth/password-reset/confirm/", views.PasswordResetConfirmView.as_view(), name="password-reset-confirm"),
    path("me/", views.MeView.as_view(), name="me"),
    path("staff/", views.StaffListCreateView.as_view(), name="staff-list"),
    path("staff/<int:pk>/", views.StaffDetailView.as_view(), name="staff-detail"),
    path("payments/", views.PaymentListView.as_view(), name="payment-list"),
    path("payments/mpesa/", views.MpesaStartView.as_view(), name="mpesa-start"),
    path("payments/callback/", views.MpesaCallbackView.as_view(), name="mpesa-callback"),
    path("stats/", views.ManagerStatsView.as_view(), name="manager-stats"),
    path("reports/sales.csv", views.SalesCsvView.as_view(), name="sales-csv"),
    path("menu/", views.MenuItemListCreateView.as_view(), name="menu-list"),
    path("menu/<int:pk>/", views.MenuItemDetailView.as_view(), name="menu-detail"),
    path("menu/<int:pk>/toggle/", views.MenuItemToggleView.as_view(), name="menu-toggle"),
    path("orders/", views.OrderListCreateView.as_view(), name="order-list"),
    path("orders/<int:pk>/set_status/", views.OrderSetStatusView.as_view(), name="order-set-status"),
    path("orders/<int:pk>/<str:action>/", views.CustomerOrderActionView.as_view(), name="order-action"),
    path("orders/<int:pk>/items/<int:item_pk>/rating/", views.OrderItemRatingView.as_view(), name="order-item-rating"),
    path("students/", views.student_list, name="student-list"),
    path("contact/", views.contact_message, name="contact-message"),
]