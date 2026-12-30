# WhatsApp passes (MSG91)

When a booking is paid, the visitor gets their pass on WhatsApp: a picture with
the QR code, and the details in text. It works the same way as the Azhagan
Murugan Temple tickets, with its own template.

- It is sent once, when the booking is first confirmed.
- A failed message never affects the booking. The service tries again after 5
  minutes, three attempts in all. After that, staff can send it with
  `POST /bookings/:reference/whatsapp`.
- Every attempt is a row in `WhatsAppMessages`, with MSG91's request id or error.

## 1. Create the template

MSG91 → WhatsApp → Templates → Create template. WhatsApp must approve it before
anything can be sent.

| Field             | Value                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------- |
| Name              | `mahayagam_pass`                                                                      |
| Category          | **Utility**                                                                           |
| Language          | English                                                                               |
| Header            | **Image**. Upload any sample pass for the review.                                     |
| Footer            | `Mahayagam 2.0, Hosur`                                                                |
| Button (optional) | **Visit website**, dynamic URL, text `View pass`, URL `https://<website>/?pass={{1}}` |

Body. The **order of the five variables matters**:

```
Vanakkam {{1}} 🙏

Your *{{2}}* for *Mahayagam 2.0* is confirmed.

📅 *Saturday, 6 March 2027*
⏰ *6 PM to 6 AM*
📍 *Adhiyaman College, Hosur*
👤 {{3}}
💰 {{4}}

🔖 Ref: {{5}}

Please show the QR code above at the gate.
```

Samples for the review: `Meena`, `Rudra pass`, `3 people`, `₹7,500`,
`3f2b8c1e-7a4d-4e6b-9c0f-1d2e3f4a5b6c`.

## 2. Settings

| Setting                    | Value                                                                    |
| -------------------------- | ------------------------------------------------------------------------ |
| `MSG91_AUTH_KEY`           | MSG91 → Authkey                                                          |
| `MSG91_WHATSAPP_NUMBER`    | The WhatsApp number in MSG91, with the country code                      |
| `MSG91_PASS_TEMPLATE`      | `mahayagam_pass`                                                         |
| `MSG91_TEMPLATE_LANGUAGE`  | The template's language code, `en` by default                            |
| `MSG91_TEMPLATE_NAMESPACE` | From the template's code sample in MSG91, if it shows one                |
| `MSG91_PASS_BUTTON`        | `true` only if the template has the button, or MSG91 refuses the message |
| `PUBLIC_SERVICE_URL`       | This service's public `https://` address                                 |

MSG91 downloads the picture from `PUBLIC_SERVICE_URL`, so a message cannot be
sent in full from a laptop unless a tunnel gives it a public address.

## 3. Check it

Book a pass with your own number. If nothing arrives, look at the last rows of
`WhatsAppMessages`, then find the request id in MSG91 → WhatsApp → Logs.
