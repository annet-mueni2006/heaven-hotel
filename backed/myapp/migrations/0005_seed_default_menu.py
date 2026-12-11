from django.db import migrations


DEFAULT_MENU = [
    {
        "name": "Avocado toast",
        "category": "Breakfast",
        "price": "850.00",
        "description": "Sourdough, smashed avocado, feta & chilli honey.",
        "image": "https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=700&q=80",
    },
    {
        "name": "Berry pancakes",
        "category": "Breakfast",
        "price": "780.00",
        "description": "Fluffy buttermilk stacks with berries & maple.",
        "image": "https://images.unsplash.com/photo-1528207776546-365bb710ee93?auto=format&fit=crop&w=700&q=80",
    },
    {
        "name": "Eggs benedict",
        "category": "Breakfast",
        "price": "950.00",
        "description": "Poached eggs, hollandaise & toasted brioche.",
        "image": "https://images.unsplash.com/photo-1608039829572-78524f79c4c7?auto=format&fit=crop&w=700&q=80",
    },
    {
        "name": "Grilled salmon",
        "category": "Mains",
        "price": "1850.00",
        "description": "Herb-crusted salmon, greens & lemon butter.",
        "image": "https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=700&q=80",
    },
    {
        "name": "House beef burger",
        "category": "Mains",
        "price": "1450.00",
        "description": "Angus beef, aged cheddar & hand-cut fries.",
        "image": "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=700&q=80",
    },
    {
        "name": "Garden chicken bowl",
        "category": "Mains",
        "price": "1250.00",
        "description": "Grilled chicken, grains, avocado & tahini.",
        "image": "https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=80",
    },
    {
        "name": "Margherita pizza",
        "category": "Pizza",
        "price": "1350.00",
        "description": "San Marzano tomato, fior di latte & basil.",
        "image": "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=700&q=80",
    },
    {
        "name": "Chocolate fondant",
        "category": "Desserts",
        "price": "650.00",
        "description": "Warm dark chocolate cake with vanilla cream.",
        "image": "https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=700&q=80",
    },
    {
        "name": "Lemon tart",
        "category": "Desserts",
        "price": "550.00",
        "description": "Buttery pastry, bright lemon curd & cream.",
        "image": "https://images.unsplash.com/photo-1519915028121-7d3463d20b13?auto=format&fit=crop&w=700&q=80",
    },
    {
        "name": "Vanilla iced latte",
        "category": "Drinks",
        "price": "450.00",
        "description": "Double espresso, milk & house vanilla.",
        "image": "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=700&q=80",
    },
    {
        "name": "Fresh passion juice",
        "category": "Drinks",
        "price": "350.00",
        "description": "Freshly pressed passion fruit, served chilled.",
        "image": "https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=700&q=80",
    },
]


def seed_menu(apps, schema_editor):
    database = schema_editor.connection.alias
    MenuItem = apps.get_model("myapp", "MenuItem")
    Category = apps.get_model("myapp", "Category")
    if MenuItem.objects.using(database).exists():
        return

    for dish in DEFAULT_MENU:
        category, _ = Category.objects.using(database).get_or_create(name=dish["category"])
        MenuItem.objects.using(database).create(category=category, **{
            key: value for key, value in dish.items() if key != "category"
        })


class Migration(migrations.Migration):

    dependencies = [
        ("myapp", "0004_category_alter_menuitem_options_and_more"),
    ]

    operations = [
        migrations.RunPython(seed_menu, migrations.RunPython.noop),
    ]
