from django.contrib import admin
from .models import Category, ContactMessage, MenuItem, Order, OrderItem, Payment, Profile, Student

# Register your models here.
admin.site.register(Student)
admin.site.register(ContactMessage)
admin.site.register(Profile)
admin.site.register(Category)
admin.site.register(MenuItem)
admin.site.register(Order)
admin.site.register(OrderItem)
admin.site.register(Payment)
