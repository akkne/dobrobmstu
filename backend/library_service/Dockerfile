FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY backend/library_service/src/LibraryService.csproj backend/library_service/src/
RUN dotnet restore backend/library_service/src/LibraryService.csproj
COPY backend/ai_context/src/Library/LibraryRecord*.cs backend/ai_context/src/Library/
COPY backend/ai_context/catalog/bmstu-demo.json backend/ai_context/catalog/
COPY backend/library_service/src/ backend/library_service/src/
RUN dotnet publish backend/library_service/src/LibraryService.csproj --no-restore -c Release -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app .
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "LibraryService.dll"]
