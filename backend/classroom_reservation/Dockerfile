FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /build
COPY src/ClassroomReservation.csproj src/
RUN dotnet restore src/ClassroomReservation.csproj
COPY src/ src/
RUN dotnet publish src/ClassroomReservation.csproj -c Release --no-restore -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
ENV ASPNETCORE_HTTP_PORTS=8080
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "ClassroomReservation.dll"]
