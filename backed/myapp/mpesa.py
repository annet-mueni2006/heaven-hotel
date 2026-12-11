import base64
import json
from datetime import datetime
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from urllib.request import Request, urlopen

from django.conf import settings


class MpesaError(Exception):
    pass


def _request_json(url, *, method="GET", headers=None, body=None):
    request = Request(url, data=body, headers=headers or {}, method=method)
    try:
        with urlopen(request, timeout=20) as response:
            payload = json.loads(response.read().decode("utf-8"))
            if not isinstance(payload, dict):
                raise MpesaError("M-Pesa returned an invalid response.")
            return payload
    except MpesaError:
        raise
    except HTTPError as issue:
        raise MpesaError(f"M-Pesa service returned HTTP {issue.code}.") from issue
    except (URLError, TimeoutError, json.JSONDecodeError) as issue:
        raise MpesaError("Could not communicate with the M-Pesa service.") from issue


def _credentials():
    required = (
        "MPESA_CONSUMER_KEY",
        "MPESA_CONSUMER_SECRET",
        "MPESA_SHORTCODE",
        "MPESA_PASSKEY",
        "MPESA_CALLBACK_URL",
        "MPESA_CALLBACK_TOKEN",
    )
    missing = [name for name in required if not getattr(settings, name, "")]
    if missing:
        raise MpesaError("M-Pesa is not configured. Set the required Daraja environment variables.")

    callback_parts = urlsplit(settings.MPESA_CALLBACK_URL)
    if callback_parts.scheme != "https" or not callback_parts.netloc:
        raise MpesaError("MPESA_CALLBACK_URL must be an HTTPS URL reachable by Safaricom.")
    return callback_parts


def get_access_token():
    _credentials()
    sandbox = getattr(settings, "MPESA_ENVIRONMENT", "sandbox").lower() != "production"
    host = "https://sandbox.safaricom.co.ke" if sandbox else "https://api.safaricom.co.ke"
    credentials = f"{settings.MPESA_CONSUMER_KEY}:{settings.MPESA_CONSUMER_SECRET}".encode()
    authorization = base64.b64encode(credentials).decode("ascii")
    response = _request_json(
        f"{host}/oauth/v1/generate?grant_type=client_credentials",
        headers={"Authorization": f"Basic {authorization}"},
    )
    token = response.get("access_token")
    if not token:
        raise MpesaError("M-Pesa did not return an access token.")
    return token


def start_stk_push(*, access_token, order, phone, amount):
    callback_parts = _credentials()
    sandbox = getattr(settings, "MPESA_ENVIRONMENT", "sandbox").lower() != "production"
    host = "https://sandbox.safaricom.co.ke" if sandbox else "https://api.safaricom.co.ke"
    callback_query = dict(parse_qsl(callback_parts.query, keep_blank_values=True))
    callback_query["token"] = settings.MPESA_CALLBACK_TOKEN
    callback_url = urlunsplit(
        callback_parts._replace(query=urlencode(callback_query))
    )
    timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
    password = base64.b64encode(
        f"{settings.MPESA_SHORTCODE}{settings.MPESA_PASSKEY}{timestamp}".encode()
    ).decode("ascii")
    payload = {
        "BusinessShortCode": settings.MPESA_SHORTCODE,
        "Password": password,
        "Timestamp": timestamp,
        "TransactionType": getattr(settings, "MPESA_TRANSACTION_TYPE", "CustomerPayBillOnline"),
        "Amount": int(amount),
        "PartyA": phone,
        "PartyB": settings.MPESA_SHORTCODE,
        "PhoneNumber": phone,
        "CallBackURL": callback_url,
        "AccountReference": f"Order-{order.pk}",
        "TransactionDesc": f"Hotel order {order.pk}",
    }
    response = _request_json(
        f"{host}/mpesa/stkpush/v1/processrequest",
        method="POST",
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        },
        body=json.dumps(payload).encode("utf-8"),
    )
    if str(response.get("ResponseCode")) != "0":
        raise MpesaError(response.get("ResponseDescription") or "M-Pesa rejected the STK request.")
    if not response.get("CheckoutRequestID"):
        raise MpesaError("M-Pesa did not return a checkout request ID.")
    return response
