# Matkollen

Ha koll på vad du handlar och har hemma.

En app för hushållet som håller koll på vilken mat som finns hemma, så att mindre mat behöver slängas.

## Vad appen gör

- **Hemma nu** – allt som finns i kyl, frys och skafferi, sorterat efter vad som behöver ätas först (rött, gult, grönt).
- **Har vi … hemma?** – sökfält att använda i affären.
- **Lägg in kvitto** – fota kvittot (gärna i flera delar om det är långt) så läser Claude av varor och priser.
- **Inventera hemma** – fota kyl, frys och skafferi eller skriv en lista för att lägga in det som redan finns.
- **Frys in / Tina** – flytta varor mellan kyl och frys med ny hållbarhet, och påminnelser om det som legat länge i frysen.
- **Vad blir det för mat?** – receptförslag utifrån det som finns hemma och går ut först; det som saknas kan läggas i inköpslistan.
- **Inköpslista** – delad lista som varnar om varan redan finns hemma eller ofta slängs, och föreslår det ni brukar köpa.
- **Kostnad och svinn** – sammanställning per vecka och månad, per varutyp, mest köpta och mest slängda varor.
- **Excel-export** – kvitton, varor och sammanställningar i en .xlsx-fil.

## Teknik

Allt ligger i en enda fil, `index.html` (HTML, CSS och JavaScript utan byggsteg).

Appen är gjord för att köras som en artifact på claude.ai och använder plattformens funktioner där:

| Funktion | Används till |
|---|---|
| `db` | Delad lista mellan alla som öppnar appen |
| `sample` (med bilder) | Läsa kvitton och foton, föreslå recept |
| `downloads` | Spara Excel-filen |

Öppnas filen utanför claude.ai fungerar listan, sökningen, inköpslistan och statistiken, men data sparas då bara i webbläsaren (localStorage). Kvittoläsning, inventering med foto, receptförslag och Excel-nedladdning kräver claude.ai.

Excel-filen skapas med [SheetJS](https://sheetjs.com/) 0.18.5, som laddas från cdnjs när knappen trycks.
