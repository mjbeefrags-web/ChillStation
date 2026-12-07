from django.contrib import admin
from .models import Album, Track

class TrackInline(admin.TabularInline):
    model = Track
    extra = 1

@admin.register(Album)
class AlbumAdmin(admin.ModelAdmin):
    inlines = [TrackInline]
