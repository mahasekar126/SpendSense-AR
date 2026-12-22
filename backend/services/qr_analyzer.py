import re
import urllib.parse
from typing import Dict, Any, List

# Common suspicious keywords in deceptive URLs
SUSPICIOUS_KEYWORDS = [
    "verify", "login", "signin", "banking", "secure", "update", "account-alert",
    "kyc", "otp", "password", "free-gift", "claim-reward", "lottery", "crypto-giveaway"
]

SUSPICIOUS_EXTENSIONS = [
    ".exe", ".apk", ".bat", ".cmd", ".msi", ".scr", ".vbs", ".ps1", ".jar"
]

SUSPICIOUS_TLDS = [
    ".top", ".xyz", ".buzz", ".monster", ".work", ".stream", ".gq", ".ml", ".cf", ".ga"
]


def analyze_qr_content(raw_payload: str) -> Dict[str, Any]:
    """
    Analyzes decoded QR content using transparent, explainable heuristic security rules.
    Returns categorized risk evaluation, explainable reasons, parsed metadata, and guidance.
    """
    cleaned = raw_payload.strip()
    if not cleaned:
        return {
            "payload_format": "EMPTY",
            "risk_level": "UNKNOWN",
            "risk_score": 0,
            "risk_reasons": ["Payload is empty."],
            "recommended_action": "Rescan or provide valid QR code data.",
            "parsed_details": {},
            "limitations": "Empty payload cannot be assessed."
        }

    reasons: List[str] = []
    risk_score = 0
    parsed_details: Dict[str, Any] = {}
    payload_format = "PLAIN_TEXT"

    # Check for UPI payment scheme (e.g. upi://pay?pa=merchant@okaxis&pn=SuperStore&am=150.00)
    if cleaned.lower().startswith("upi://pay"):
        payload_format = "UPI_PAYMENT"
        reasons.append("Detected UPI payment string.")
        
        try:
            parsed_url = urllib.parse.urlparse(cleaned)
            params = urllib.parse.parse_qs(parsed_url.query)
            
            pa = params.get("pa", [None])[0]  # Payee address / VPA
            pn = params.get("pn", [None])[0]  # Payee name
            am = params.get("am", [None])[0]  # Amount
            cu = params.get("cu", ["INR"])[0] # Currency
            tn = params.get("tn", [None])[0]  # Note
            
            parsed_details["vpa"] = pa
            parsed_details["payee_name"] = pn
            parsed_details["amount"] = float(am) if am else None
            parsed_details["currency"] = cu
            parsed_details["note"] = tn

            if not pa:
                risk_score += 40
                reasons.append("UPI string missing payee address (pa parameter).")
            else:
                reasons.append(f"Payee Address (VPA): {pa}")

            if not pn:
                risk_score += 20
                reasons.append("Payee merchant name is omitted from payment request.")
            else:
                reasons.append(f"Declared Payee Name: {pn}")

            if am:
                reasons.append(f"Pre-filled Amount: ₹{float(am):,.2f}")

        except Exception as e:
            risk_score += 30
            reasons.append(f"Error parsing UPI parameters: {str(e)}")

    # Check for Wi-Fi QR code
    elif cleaned.startswith("WIFI:"):
        payload_format = "WIFI_CONFIG"
        reasons.append("Detected Wi-Fi network configuration payload.")
        ssid_match = re.search(r"S:([^;]+);", cleaned)
        if ssid_match:
            parsed_details["ssid"] = ssid_match.group(1)
            reasons.append(f"Network SSID: {ssid_match.group(1)}")
        if "T:nopass" in cleaned:
            risk_score += 30
            reasons.append("Wi-Fi network is unencrypted (no password required).")

    # Check for Web URL or executable URI schemes
    elif (
        cleaned.lower().startswith(("javascript:", "data:", "vbscript:", "intent:", "blob:"))
        or re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", cleaned)
        or cleaned.lower().startswith("www.")
    ):
        payload_format = "URI_SCHEME" if cleaned.lower().startswith(("javascript:", "data:", "vbscript:", "intent:", "blob:")) else "URL"
        url_to_parse = cleaned if "://" in cleaned else "http://" + cleaned
        try:
            parsed = urllib.parse.urlparse(url_to_parse)
            scheme = (parsed.scheme or "http").lower()
            hostname = (parsed.hostname or "").lower()
            path = parsed.path.lower()

            parsed_details["scheme"] = scheme
            parsed_details["hostname"] = hostname
            parsed_details["path"] = parsed.path

            # Rule 1: Dangerous schemes
            if scheme in ["javascript", "data", "vbscript", "intent"]:
                risk_score += 85
                reasons.append(f"Dangerous URI scheme '{scheme}' can execute arbitrary client code.")
            elif scheme == "http":
                risk_score += 25
                reasons.append("Connection uses unencrypted HTTP instead of secure HTTPS.")
            elif scheme == "https":
                reasons.append("Connection uses secure HTTPS transport.")

            # Rule 2: IP address hostname (e.g. http://192.168.1.1 or http://45.33.32.156)
            if re.match(r"^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$", hostname):
                risk_score += 50
                reasons.append(f"Hostname '{hostname}' is a raw IP address rather than a registered domain.")

            # Rule 3: Embedded credentials (user:pass@domain)
            if "@" in parsed.netloc:
                risk_score += 60
                reasons.append("URL contains embedded credentials ('@' in authority section), a common spoofing tactic.")

            # Rule 4: Suspicious executable extensions in path
            for ext in SUSPICIOUS_EXTENSIONS:
                if path.endswith(ext):
                    risk_score += 70
                    reasons.append(f"URL points directly to an executable binary file ({ext}).")
                    break

            # Rule 5: Suspicious TLD
            for tld in SUSPICIOUS_TLDS:
                if hostname.endswith(tld):
                    risk_score += 20
                    reasons.append(f"Domain uses high-abuse top-level domain ({tld}).")
                    break

            # Rule 6: Phishing keywords in hostname or path
            found_keywords = [kw for kw in SUSPICIOUS_KEYWORDS if kw in hostname or kw in path]
            if found_keywords:
                risk_score += 25
                reasons.append(f"URL contains sensitive authentication/phishing markers: {', '.join(found_keywords)}.")

            # Rule 7: Excessive subdomains (e.g. secure.bank.com.fake-auth.xyz)
            subdomain_parts = hostname.split(".")
            if len(subdomain_parts) > 4:
                risk_score += 20
                reasons.append("Host contains multiple nested subdomains, which may obscure the true destination.")

            # Rule 8: Punycode / Homograph (xn--)
            if "xn--" in hostname:
                risk_score += 35
                reasons.append("Hostname contains Punycode characters (potential internationalized homograph attack).")

        except Exception as e:
            risk_score += 25
            reasons.append(f"Could not parse URL components: {str(e)}")

    else:
        # Plain text / Product code / Serial
        payload_format = "PLAIN_TEXT"
        reasons.append("Decoded content is plain text or product barcode.")
        parsed_details["length"] = len(cleaned)
        if len(cleaned) > 500:
            risk_score += 10
            reasons.append("Unusually large plain text payload.")

    # Determine risk level & standardized classification
    if risk_score >= 60:
        risk_level = "HIGH"
        risk_classification = "High Risk"
        recommended_action = "High Risk observed. Do not open or interact with this link/payload without manual verification."
    elif risk_score >= 25:
        risk_level = "CAUTION"
        risk_classification = "Suspicious"
        recommended_action = "Suspicious payload. Verify that the destination merchant or domain is authentic before proceeding."
    else:
        risk_level = "LOW"
        risk_classification = "Low Risk"
        recommended_action = "Low Risk observed. The structure appears standard, but always confirm the merchant before payment."

    return {
        "raw_payload": cleaned,
        "payload_format": payload_format,
        "risk_level": risk_level,
        "risk_classification": risk_classification,
        "risk_score": min(risk_score, 100),
        "risk_reasons": reasons,
        "recommended_action": recommended_action,
        "parsed_details": parsed_details,
        "limitations": "Heuristic structural risk evaluation only. Does not claim definitive authenticity or counterfeit status without authoritative verification data."
    }


def extract_product_from_qr(raw_payload: str) -> Dict[str, Any]:
    """
    Attempts to decode product and price information from a QR code payload.
    Does NOT assume every QR code contains a price.
    Does NOT treat QR risk results as proof of the product's price or authenticity.
    """
    cleaned = raw_payload.strip() if raw_payload else ""
    result = {
        "has_product_info": False,
        "product_name": None,
        "extracted_price": None,
        "raw_payload": cleaned,
        "confidence_note": "No product price detected in this QR code."
    }

    if not cleaned:
        return result

    # 1. Try parsing JSON format (e.g. {"name": "Shirt", "price": 850})
    try:
        import json
        if cleaned.startswith("{") and cleaned.endswith("}"):
            data = json.loads(cleaned)
            price_val = data.get("price") or data.get("amount") or data.get("cost")
            name_val = data.get("name") or data.get("product") or data.get("item") or data.get("title")
            if price_val is not None:
                try:
                    p = float(price_val)
                    if p > 0:
                        result["extracted_price"] = p
                        result["has_product_info"] = True
                        result["product_name"] = str(name_val).strip() if name_val else "Product Item"
                        result["confidence_note"] = "Extracted price and product details from JSON QR payload."
                        return result
                except (ValueError, TypeError):
                    pass
    except Exception:
        pass

    # 2. Try parsing URL query parameters (e.g. https://shop.com/item?price=850&name=Shirt)
    if "://" in cleaned or cleaned.startswith("www."):
        try:
            url_to_parse = cleaned if "://" in cleaned else "http://" + cleaned
            parsed = urllib.parse.urlparse(url_to_parse)
            qs = urllib.parse.parse_qs(parsed.query)
            
            # Check price keys
            for p_key in ["price", "amount", "cost", "amt", "val"]:
                if p_key in qs:
                    try:
                        p = float(qs[p_key][0])
                        if p > 0:
                            result["extracted_price"] = p
                            result["has_product_info"] = True
                            break
                    except (ValueError, TypeError):
                        pass

            # Check name keys
            for n_key in ["item", "name", "product", "title", "desc", "pn"]:
                if n_key in qs:
                    result["product_name"] = qs[n_key][0].strip()
                    break

            if result["has_product_info"]:
                result["confidence_note"] = "Extracted price candidate from QR web destination parameters."
                return result
        except Exception:
            pass

    # 3. Check for UPI payment URI (e.g. upi://pay?pa=...&pn=Store&am=450.00)
    if cleaned.lower().startswith("upi://pay"):
        try:
            parsed = urllib.parse.urlparse(cleaned)
            qs = urllib.parse.parse_qs(parsed.query)
            am = qs.get("am", [None])[0]
            pn = qs.get("pn", [None])[0]
            if am:
                try:
                    p = float(am)
                    if p > 0:
                        result["extracted_price"] = p
                        result["product_name"] = pn.strip() if pn else "UPI Merchant Item"
                        result["has_product_info"] = True
                        result["confidence_note"] = f"Extracted requested payment amount (₹{p:,.2f}) from UPI payment parameters."
                        return result
                except (ValueError, TypeError):
                    pass
        except Exception:
            pass

    # 4. Check for key-value text lines: e.g. "Item: Headphones \n Price: 1299"
    price_match = re.search(r"(?:price|mrp|cost|selling price)\s*[:=-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]+(?:\.[0-9]{1,2})?)", cleaned, re.IGNORECASE)
    if price_match:
        try:
            p = float(price_match.group(1))
            if p > 0:
                result["extracted_price"] = p
                result["has_product_info"] = True
                name_match = re.search(r"(?:item|product|name|desc)\s*[:=-]?\s*([^\n\r,]+)", cleaned, re.IGNORECASE)
                if name_match:
                    result["product_name"] = name_match.group(1).strip()
                else:
                    result["product_name"] = "Scanned Tag Item"
                result["confidence_note"] = "Extracted price from structured text pattern in QR payload."
                return result
        except (ValueError, TypeError):
            pass

    return result
