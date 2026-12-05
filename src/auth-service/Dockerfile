# -------------------------------------------------
# Build stage – compiles the Spring Boot jar without tests
# -------------------------------------------------
FROM maven:3.9.9-eclipse-temurin-21 AS build

WORKDIR /app

COPY pom.xml .
COPY src ./src

# Skip compiling and running tests; reuse Maven cache across builds
RUN --mount=type=cache,target=/root/.m2 mvn -B package -Dmaven.test.skip=true

# -------------------------------------------------
# Runtime stage – minimal JRE + packaged jar
# -------------------------------------------------
FROM eclipse-temurin:21-jre-alpine

ARG USER=appuser
RUN addgroup -S $USER && adduser -S $USER -G $USER
USER $USER

WORKDIR /app

COPY --from=build /app/target/*.jar app.jar

EXPOSE 8080

ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-XX:MaxRAMPercentage=75.0", "-XX:+UseSerialGC", "-jar", "app.jar"]
