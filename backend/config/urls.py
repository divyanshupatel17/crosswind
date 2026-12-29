from django.urls import path

from trips import views

urlpatterns = [
    path("api/health", views.health),
    path("api/places", views.PlacesView.as_view()),
    path("api/plan", views.PlanView.as_view()),
]
