from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import InvalidToken, AuthenticationFailed

class CookieJWTAuthentication(JWTAuthentication):
    def authenticate(self, request):
        candidates = []
        cookie_token = request.COOKIES.get("access_token")
        if cookie_token:
            candidates.append(cookie_token)

        header = self.get_header(request)
        if header is not None:
            header_token = self.get_raw_token(header)
            if header_token and header_token not in candidates:
                candidates.append(header_token)

        for raw_token in candidates:
            try:
                validated_token = self.get_validated_token(raw_token)
                return self.get_user(validated_token), validated_token
            except (InvalidToken, AuthenticationFailed):
                continue

        return None