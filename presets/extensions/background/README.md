# VideoNodes Studio háttérbővítmények

Egy bővítmény önálló, telepíthető JSON-fájl. A gyári példák ebben a könyvtárban találhatók. A formátum a Canvas 2D rajzolási műveleteit írja le adatként. A VideoNodes Studio ezekből építi fel az egyedi vezérlőket és a képkockákat. Ugyanaz a leírás működik az előnézetben és a videóexportban. Mentéskor az alkalmazás a definíciót és a beállított értékeket is a projektbe vagy a háttérsablonba teszi.

A **Teendősorok** gyári minta a teendőlista hozzáadás, kipipálás és törlés műveleteit jeleníti meg ismétlődő animációban. [A minta alapjául szolgáló NashTech cikk](https://blog.nashtechglobal.com/building-interactive-web-applications-with-vanilla-javascript/)

A VideoNodes Studio csomagjában kiadott bővítményeket az itt található `index.js` sorolja fel. A felhasználói JSON-fájlokat a Háttérszerkesztő **Mentések betöltése** paneljén lehet beolvasni.

## Fájlformátum

A fájl neve végződhet `.background-extension.videonodes.json`-ra. A `format` értéke `VideoNodes`, a `version` értéke `1`, a `kind` értéke `background-extension`. Az `id` legyen egyedi, például `szerzo.minta`. Új verziónál azonos minta esetén maradhat ugyanaz. A `title` a galériában látható név. Opcionálisan adható `preview` JPEG data URL.

A `data` mező tartalma

| Mező | Érték |
| --- | --- |
| `mode` | `gradient` színátmenet, `pattern` generált minta, `image` képre rajzolt effekt |
| `engine` | `canvas-2d`, illetve a beépített `light-streaks`, `halftone-shapes` és `surge-wave` |
| `animated` | `true` esetén a `$time` a jelenet ideje másodpercben. Statikus bővítménynél nulla. |
| `controls` | Legfeljebb 12 vezérlő egyedi `key`, olvasható `label` és `initial` értékkel |
| `layers` | 1–12 réteg rajzolási sorrendben |

A `range` vezérlőnél add meg a `min`, `max`, `initial` számokat, továbbá az opcionális `step` lépésközt és `unit` egységet. A `color` hatjegyű HEX-színt, a `toggle` pedig `true` vagy `false` kezdőértéket kap. A vezérlőkre a rétegekben `$kulcs` formában hivatkozhatsz. A kapcsoló számkifejezésben 1 vagy 0 értékű.

## Rétegek

A vízszintes koordináták és méretek a képkocka szélességéhez, a függőlegesek a magasságához viszonyított arányok. Az `x: 0.5, y: 0.5` a kép középpontja. A radiális sugár a rövidebb képmérethez viszonyított arány.

| `shape` | Mezők |
| --- | --- |
| `rect` | `x`, `y` bal felső sarok, `width`, `height`, `color` |
| `ellipse` | `x`, `y` középpont, `width`, `height`, `color` |
| `linear` | `x`, `y`, `x2`, `y2` végpontok és `stops` |
| `radial` | `x`, `y` középpont, `radius` és `stops` |

A színátmenet 2–8 megállót fogad. Minden megállóban az `at` a 0 és 1 közötti pozíció, a `color` a HEX-szín vagy színvezérlő, az opcionális `alpha` az áttetszőség 0 és 1 között. A rétegenkénti `opacity` az egész rétegre hat. Az opcionális `blend` értékei `source-over`, `screen`, `multiply`, `overlay`, `lighter`. Az opcionális `repeat` rétegenként legfeljebb 48 példányt rajzol. Ezek 0-tól számozott sorszáma `$index`, az ismétlésszámmal elosztott sorszáma `$fraction`. Egy képkockára összesen legfeljebb 96 példány kerül.

A számmezőkben szám, számos vezérlő vagy JSON-tömbként megadott kifejezés használható. A `["mul", "$time", "$speed"]` például a jelenet idejét szorozza a sebességgel. Az `add`, `sub`, `mul`, `div`, `mod`, `min`, `max` két, a `sin`, `cos`, `abs`, `floor` egy értéket fogad. A szögfüggvények radiánban dolgoznak. A program a kifejezések mélységét és a rétegek számát korlátozza.

A színátmenet és a generált minta fekete vászonra rajzol. Képmódban a rétegek a felhasználó által betöltött, elhelyezett kép fölé kerülnek. A képre rajzolt bővítmény használatához adj képet a kártyához.

## Áramló fénycsíkok

Az `Atmeneti` mappából átvett generátor a fenti fájlkeretet és a VideoNodes Studio beépített `light-streaks` rajzolóját használja. Ehhez a motorhoz `pattern` módban a `data.initial` objektum adhat kezdőértékeket a `src/light-streaks-settings.js` vezérlőihez. A módosított értékeket a háttérsablon és a projekt is menti. A `seed` rögzíti a sávok eloszlását, az animációt pedig a jelenet ideje vezérli. A rajzoló WebGL 2-t használ, ahol elérhető, és egy kisebb felbontású szoftveres képet készít a többi böngészőben.

## Animált halftone formák

A `halftone-shapes` beépített motor `pattern` módú JSON-fájlja a `src/halftone-settings.js` vezérlőinek kezdőértékeit fogadhatja a `data.initial` mezőben. A minta a jelenet idejéből számítja a képkockákat WebGL 2-vel vagy WebGL-lel. A kattintási hullámok az élő előnézetben játszhatók le. Az automatikus hullámok, illetve a rögzített és a keringő középpont hatása a videóexportban is megjelenik.

## Surge · Kobaltkék szemcsehullám

A `surge-wave` gyári bővítmény a VideoNodes saját WebGL-rajzolójával jeleníti meg a hullámot, a tarajt és a szétváló szemcséket. WebGL nélkül a Canvas változat fut. A vezérlők kezdőértékeit a `data.initial` tartalmazhatja. Az elérhető mezőket a `src/surge-settings.js` sorolja fel. A kamera és a hullám mozgása a jelenet idejét követi. [Luis Bizarro Surge-demója](https://webgpu.toys/surge/)

A kamera vízszintesen és függőlegesen is eltolható. Az előnézet vásznán az egér mozgatásával terelhetők a szemcsék. Az automatikus egérpálya a jelenet idejéhez igazodik, így exportban is fut. A Színátmenet mód a paletta pontjaiból mintavételezi a hátteret, az árnyékokat, a szemcséket és a permetet.
