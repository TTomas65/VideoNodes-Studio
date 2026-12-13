# A VideoNodes Studio beépített sablonjai

A program buildeléskor betölti az ebbe a könyvtárba vagy almappáiba tett JSON-sablonokat. A sablonválasztók csak az adott kártyához tartozó fájlokat jelenítik meg, a saját mentések előtt.

A kártya szerkesztőjében mentsd el a mintát sablonként, majd másold ide az elkészült `.videonodes.json` fájlt. Minden sablon egyedi, tartós `id` mezőt kap. Ha egy beépített sablont lecserélsz, megtarthatod ezt az azonosítót. Kézzel szerkesztett sablonnál a `format` mező értéke `VideoNodes`, a `version` értéke `1`. A `title` a galériában látható név. Az opcionális `at` számérték egy ezredmásodperces UNIX-idő, a `preview` opcionális JPEG data URL.

| `kind` | `data` |
| --- | --- |
| `text-style` | `kind: "style"`, `caption` a szöveges tartalommal és a formázásával |
| `text-card` | `kind: "card"`, `caption` teljes szöveg- és animációs beállításokkal, `width` kártyaszélességgel |
| `background`, `transition`, `audio`, `render`, `video` | `settings` a kártya beállításaival, `width` kártyaszélességgel |
| `project` | Teljes VideoNodes Studio-projekt vászonnal és bekötésekkel |

A személyes projektek és sablonok a felhasználó által választott mappába vagy a böngésző letöltései közé kerülnek. Ebbe a könyvtárba másolni a programmal együtt terjesztendő fájlokat érdemes.

A hozzáadható szövegstílusok és animációk formátumát a [szövegbővítmények leírása](../extensions/text/README.md) tartalmazza.
