import uuid

from django.db import models
from django.contrib.auth.models import AbstractUser, UserManager

# Create your models here.
class UserManager(UserManager):
    use_in_migrations = True
    
    def create_user(self, email, password=None, **extra_fields):
        if not email:
            return ValueError("Email address is require")
        
        email = self.normalize_email(email)
        
        user = self.model(
            email=email,
            **extra_fields
        )
        
        user.set_password(password)
        user.save(using=self._db)
        
        return user
    
    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        
        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True")
        
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True")
        
        return self.create_user(email, password, **extra_fields)
    
class User(AbstractUser):
    
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )
    
    username = None
    
    email = models.EmailField(unique=True)
    
    job_title = models.CharField(max_length=200, blank=True)
    
    avatar_url = models.CharField(max_length=500, blank=True)
    avatar_data = models.BinaryField(null=True, blank=True, editable=False)
    avatar_content_type = models.CharField(max_length=100, blank=True, default="")
    
    last_seen_at = models.DateTimeField(null=True, blank=True)
    
    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = []
    
    objects = UserManager()
    
    def __str__(self):
        return self.email