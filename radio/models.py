from django.db import models

class Album(models.Model):
    name = models.CharField(max_length=100)
    cover = models.ImageField(upload_to="album_cover/", blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name

class Track(models.Model):
    album = models.ForeignKey(Album, related_name="tracks", on_delete=models.CASCADE)
    title = models.CharField(max_length=120)
    file = models.FileField(upload_to="tracks/", blank=True, null=True)
    is_8d = models.BooleanField(default=True)
    order = models.IntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]

   

