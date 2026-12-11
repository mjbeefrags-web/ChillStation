from django.urls import path

from . import views

app_name = "radio"

urlpatterns = [
    path("", views.home, name="home"),
    path("search/", views.search, name="search"),
    path("library/", views.library, name="library"),
    path("liked/", views.liked, name="liked"),
    path("downloads/", views.downloads, name="downloads"),
    path("album/<int:pk>/", views.album_detail, name="album_detail"),
    path("playlist/<int:pk>/", views.playlist_detail, name="playlist_detail"),
    path("catalog/album/<str:key>/", views.catalog_album, name="catalog_album"),

    path("api/catalog/search", views.api_catalog_search, name="api_catalog_search"),
    path("api/lyrics/<int:pk>", views.api_lyrics, name="api_lyrics"),
    path("api/downloads", views.api_downloads, name="api_downloads"),
    path("api/downloads/new", views.api_download, name="api_download"),
    path("api/downloads/clear", views.api_downloads_clear, name="api_downloads_clear"),
    path("api/downloads/<int:pk>/retry", views.api_download_retry, name="api_download_retry"),
    path("api/tracks", views.api_tracks, name="api_tracks"),
    path("api/tracks/<int:pk>/like", views.api_like, name="api_like"),
    path("api/tracks/<int:pk>/played", views.api_played, name="api_played"),
    path("api/playlists", views.api_playlists, name="api_playlists"),
    path("api/playlists/new", views.api_playlist_create, name="api_playlist_create"),
    path("api/playlists/<int:pk>/update", views.api_playlist_update, name="api_playlist_update"),
    path("api/playlists/<int:pk>/delete", views.api_playlist_delete, name="api_playlist_delete"),
    path("api/playlists/<int:pk>/add", views.api_playlist_add, name="api_playlist_add"),
    path("api/playlists/<int:pk>/remove", views.api_playlist_remove, name="api_playlist_remove"),
    path("api/playlists/<int:pk>/reorder", views.api_playlist_reorder, name="api_playlist_reorder"),
]
