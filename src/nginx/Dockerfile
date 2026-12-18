# Stage 1: Generate self-signed TLS cert without shipping openssl in final image
FROM alpine:3.21 AS certgen

RUN apk add --no-cache openssl \
    && mkdir -p /certs \
    && openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
       -keyout /certs/ats.key \
       -out /certs/ats.crt \
       -subj "/C=MA/ST=Marrakesh/L=Ben Guerir/O=1337/CN=localhost" \
       -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
    && chmod 600 /certs/ats.key

# Stage 2: Minimal Alpine NGINX reverse proxy runtime
FROM nginx:alpine

# Remove default port-80 vhost so only our HTTPS config in nginx.conf is active
RUN rm -f /etc/nginx/conf.d/default.conf

COPY --from=certgen /certs/ats.crt /etc/ssl/certs/ats.crt
COPY --from=certgen /certs/ats.key /etc/ssl/private/ats.key
COPY nginx.conf /etc/nginx/nginx.conf

EXPOSE 443

CMD ["nginx", "-g", "daemon off;"]