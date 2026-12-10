FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /service
COPY src/Scheduling.csproj src/
RUN dotnet restore src/Scheduling.csproj
COPY src/ src/
RUN dotnet publish src/Scheduling.csproj -c Release --no-restore -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "Scheduling.dll"]
