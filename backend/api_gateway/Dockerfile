FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY src/ApiGateway.csproj .
RUN dotnet restore ApiGateway.csproj
COPY src/ .
RUN dotnet publish ApiGateway.csproj -c Release --no-restore -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
RUN chmod -R a+rX /app
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "ApiGateway.dll"]
