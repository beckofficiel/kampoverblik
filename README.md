# Kampoverblik

En fælles kampplan til Cloudflare Workers, D1 og Cloudflare Access. Inviterede brugere kan se alle kampe; kun den angivne teamleder kan oprette og ændre dem. Ændringer gemmes i D1 og er tilgængelige på tværs af enheder. Ved samtidige redigeringer afvises den sidste, hvis kampens version er forældet.

## Opsætning

Du skal bruge en Cloudflare-konto, Node.js og et domæne eller en `workers.dev`-adresse. Opsæt adgangen, **før du bruger rigtige navne**. Appen afviser alle forespørgsler, indtil Access er konfigureret.

1. Åbn en terminal i projektmappen, og kør:

   ```powershell
   npm install
   npx wrangler login
   npx wrangler d1 create kampoverblik
   ```

2. Indsæt databasens `database_id` fra kommandoens output i `wrangler.jsonc`. Kør derefter:

   ```powershell
   npx wrangler d1 execute kampoverblik --remote --file=.\schema.sql
   ```

3. I Cloudflare Zero Trust opretter du under **Access controls → Applications** en **Self-hosted** applikation for hele hjemmesidens præcise hostname. Tilføj en Allow-policy med teamlederens og de øvrige brugeres e-mailadresser, og konfigurér en loginmetode (fx engangskode via e-mail). Brug ikke en Bypass-policy eller service tokens. Dæk også eventuelle alternative hostnames med Access, eller slå dem fra.
4. Indsæt værdierne i `wrangler.jsonc`:
   - `TEAM_DOMAIN`: din Zero Trust teamadresse, fx `https://dit-team.cloudflareaccess.com`, uden afsluttende skråstreg.
   - `POLICY_AUD`: applikationens **Application Audience (AUD) Tag**, som findes under applikationens Additional settings.
   - `LEADER_EMAIL`: teamlederens præcise login-e-mail. Kun denne adresse kan gemme.
5. Udgiv:

   ```powershell
   npm run deploy
   ```

   Hvis du bruger et eget domæne, skal Workerens rute eller custom domain også konfigureres i Cloudflare. Åbn derefter adressen, log ind, og kontrollér både teamlederens og en anden brugers adgang. En bruger uden invitation må ikke kunne åbne siden, og en inviteret læser må ikke kunne gemme.

Access skal fortsat beskytte hele hjemmesiden. Workeren verificerer desuden Access-tokenets signatur, udsteder, audience og udløbstid for alle forespørgsler og kontrollerer skriverettigheden på serveren. Hvis opsætningen er forkert, afvises adgangen.

## Brug

Teamlederen opretter en kamp med modstander og dato, udfylder de relevante navne og vælger **Gem kamp**. Tomme pladser vises som «Ikke bemandet». Vælg en kamp i listen for at se eller redigere den. Ændringer ses af andre, når de genindlæser siden. Hvis en anden redigering er gemt imens, skal siden genindlæses, før du kan gemme igen.

Gem kun oplysninger, som holdet har brug for, og begræns Access-politikken til de relevante personer. Kampe bliver i databasen, indtil de fjernes af en administrator via Cloudflare D1; der er ikke en slettefunktion på hjemmesiden. Tjek organisationens regler for opbevaring af personoplysninger.

## Kontrol

```powershell
npm test
npm run check
```

Læs mere i Cloudflares dokumentation om [D1](https://developers.cloudflare.com/d1/get-started/), [Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/) og [validering af Access-token](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/).
