# -------------------------------------------------
# Build stage – compiles the Spring Boot jar without tests
# -------------------------------------------------
	FROM maven:3.9.9-eclipse-temurin-21 AS build

	WORKDIR /app
	
	# Resolve Maven dependencies first to cache this layer when only src/ changes
	COPY pom.xml .
	RUN --mount=type=cache,target=/root/.m2 mvn -B dependency:go-offline
	
	COPY src ./src
	
	# Package executable fat JAR (skip compiling and running unit tests)
	RUN --mount=type=cache,target=/root/.m2 mvn -B package -Dmaven.test.skip=true
	
	# -------------------------------------------------
	# Runtime stage – minimal JRE + packaged jar
	# -------------------------------------------------
	FROM eclipse-temurin:21-jre-alpine
	
	ARG USER=appuser
	
	WORKDIR /app
	
	RUN addgroup -S $USER \
		&& adduser -S -G $USER -H $USER \
		&& chown -R $USER:$USER /app
	
	COPY --from=build --chown=$USER:$USER /app/target/*.jar app.jar
	
	USER $USER
	
	EXPOSE 8080
	
	ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-XX:MaxRAMPercentage=75.0", "-XX:+UseSerialGC", "-jar", "app.jar"]