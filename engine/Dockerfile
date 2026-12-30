# The engine's API as a container; it listens on $PORT, as Vercel and other hosts ask (D-101).
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /engine
COPY . .
RUN dotnet publish src/Chronicler.Api -c Release -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
CMD ["sh", "-c", "ASPNETCORE_HTTP_PORTS=${PORT:-80} exec dotnet Chronicler.Api.dll"]
