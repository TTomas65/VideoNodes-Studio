# VideoNodes Studio szövegbővítmények

A fájl kiterjesztése `.text-extension.videonodes.json`. A fájl a szövegkártya fejlécében a **Külső bővítmények** gombbal, illetve a szerkesztő **Mentések betöltése** ablakában olvasható be. Az alkalmazással terjesztett mintákat ebbe a könyvtárba lehet másolni.

A fájl `format` mezője `VideoNodes`, `version` mezője `1`, `kind` mezője `text-extension`. Az `id` legfeljebb 64 betűből, számból, kötőjelből és aláhúzásjelből áll, és betűvel vagy számmal kezdődik. A `title` jelenik meg a betöltőben és az effektlistában.

## Szövegstílus

A `data.type` értéke `style`. A `data.caption` megadja a betűtípust, színeket, formázott szakaszokat, igazítást és elhelyezést. A stílus a kártyán lévő szövegre kerül. Üres kártyán a bővítmény mintaszövege jelenik meg. [Példa](midnight-blue.text-extension.videonodes.json)

## Animáció

A `data.type` értéke `animation`. A `phase` lehet `entrance`, `middle` vagy `exit`. A `seconds` az alapértelmezett időtartam másodpercben 0,1 és 180 között. A `keyframes` 2–32, időrendben megadott kulcskockából áll. Az `at` 0 és 1 közötti érték. Az első kocka időpontja 0, az utolsóé 1. A célkocka `easing` mezőjében a `smooth` simított átmenetet ad, az alapérték `linear`.

| Mező | Jelentés | Tartomány |
| --- | --- | --- |
| `x`, `y` | A kép szélességének vagy magasságának százalékában mért eltolás | −200–200 |
| `scaleX`, `scaleY` | A vízszintes és függőleges méret szorzója | 0,05–4 |
| `rotation` | Forgatás fokban | −1440–1440 |
| `opacity` | Átlátszatlanság | 0–1 |
| `blur` | Elmosódás a betűméret százalékában | 0–100 |

A hiányzó mezők a nyugalmi állapotot veszik fel. A megjelenés végén, az eltűnés elején és a köztes fázis két határán a program nyugalmi állapotot használ. A megjelenés átlátszó állapotból indul, az eltűnés átlátszó állapotban végződik. A Mozgás fülön az intenzitás, a dinamika és az időtartam állítható. A bővítmény definíciója a projektbe és a teljes szöveganimációs mentésbe is bekerül. [Példa](luminous-swoop.text-extension.videonodes.json)

A bővítmény adatfájl. A VideoNodes Studio a kulcskockákat a saját megjelenítőjével játssza le.
