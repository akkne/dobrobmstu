FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY src/AiContext.csproj .
RUN dotnet restore AiContext.csproj
COPY src/ .
RUN dotnet publish AiContext.csproj --configuration Release --no-restore -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "AiContext.dll"]
