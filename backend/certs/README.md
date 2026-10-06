This public certificate was downloaded from Supabase's certificate distribution:
https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt

Subject: Supabase Root 2021 CA
SHA-256: 80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA
Expires: 2031-04-26

The certificate is a public trust anchor, not a credential. The application uses
it only for Supabase hosts and still verifies the server certificate and hostname.
Private organizational CAs can instead be supplied through DB_SSL_CA_FILE.
Review and replace this file from Supabase's official dashboard when the provider
rotates its CA; never trust a CA learned from an unverified database connection.
