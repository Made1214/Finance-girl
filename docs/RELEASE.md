# RELEASE — Publicación y privacidad

| Campo | Valor |
|---|---|
| Dueño | Frente 4 — Publicación y privacidad |
| Estado | Borrador para fase 0 (solo documentación) |
| Fecha | 2026-12-10 |
| Decisiones que aplica | D-21 (cuenta opcional y sincronización), D-16 (persistencia local-first, sin analítica), D-17 (recuperación de datos), D-19 (hitos), D-20 (accesibilidad) |
| Documentos relacionados | [PRODUCT](PRODUCT.md), [DATA-MODEL](DATA-MODEL.md), [ARCHITECTURE](ARCHITECTURE.md), [ROADMAP](ROADMAP.md) |

> **Actualización 2026-12-10 — D-21 / [ADR 0002](adr/0002-cuenta-y-sincronizacion.md).** El MVP incluye **cuenta opcional y sincronización con Supabase**. Por eso, en todo este documento:
> - Lo que §10.5 describía para "M4 Sincronización" **se aplica ya a M1**:
>   - eliminación de cuenta en la app y por enlace web (Play);
>   - Data safety y App Privacy con *Financial info* y *Email* vinculados a la cuenta, en lugar de "Data Not Collected";
>   - política de privacidad con Supabase como encargado del tratamiento, región de los servidores y retención;
>   - cuenta de demostración para App Review.
> - Las secciones que dicen "sin cuenta / Data Not Collected" (§6) describen solo el modo sin sesión y **no** son la respuesta de los formularios de tienda.
> - Sign in with Apple se ofrece en iOS junto con Google (guideline 4.8).
> - Los tokens de sesión van en `expo-secure-store` y quedan **excluidos** del respaldo del SO.

**Cómo leer las fuentes.** Cada requisito de tienda lleva un identificador `F-xx` enlazado a la URL oficial y la fecha de consulta. Todas las fuentes se consultaron el **2026-12-10**; el apéndice (§12) tiene la lista completa. Cuando una página oficial no se pudo leer completa o no dice algo explícitamente, el punto queda marcado **"pendiente de verificar"**. No se dan cifras sin fuente. Las estimaciones propias se marcan como **(estimación)**.

**Alcance.** Este documento no crea cuentas ni envía nada a ninguna tienda. Los fragmentos de configuración (`app.json`, `eas.json`) son **propuestas** para el Frente 3: la decisión final y su ubicación en el repositorio corresponden a [ARCHITECTURE](ARCHITECTURE.md).

---

## 1. Resumen y checklist previo a publicar

### 1.1 Resumen ejecutivo

- **D-16 es compatible con ambas tiendas.** Ninguna tienda exige cuenta de usuario, servidor ni analítica. Lo que sí exigen siempre, aunque la app no recopile nada, es una **política de privacidad en una URL pública** ([F-52](https://support.google.com/googleplay/android-developer/answer/10144311), [F-14](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy); consultado 2026-12-10). Esa política también tiene que estar enlazada **dentro de la app** ([F-52](https://support.google.com/googleplay/android-developer/answer/10144311); guideline 5.1.1(i) en [F-09](https://developer.apple.com/app-store/review/guidelines/); consultado 2026-12-10). Además hace falta un **correo de contacto** (Play) y una **URL de soporte** (Apple). Por eso hay que tener un sitio web mínimo (dominio o hosting estático), aunque la app no use servidor.
- **Privacidad del MVP.** Si ningún SDK envía datos fuera del dispositivo, se puede responder en Play que **no se recopilan ni comparten datos** y en Apple "No, we do not collect data from this app", lo que muestra la etiqueta **"Data Not Collected"** (§6).
- **Cuello de botella en el calendario de M1 (D-19).** Una cuenta **personal** de Play creada después del 2023-11-13 necesita una **prueba cerrada con al menos 12 testers inscritos durante 14 días consecutivos** antes de poder pedir acceso a producción. Esa solicitud se revisa en "siete días o menos", aunque a veces tarda más ([F-03](https://support.google.com/googleplay/android-developer/answer/14151465); consultado 2026-12-10). Hay que reservar unas 4–5 semanas de calendario de tiendas dentro de M1 **(estimación)** (§4.4).
- **D-17, respaldo del SO.** La base de datos de Expo SQLite **entra por defecto** en Android Auto Backup y en el respaldo de iCloud/ordenador. Sobrevive a un cambio de dispositivo **de la misma plataforma** solo si la usuaria tiene el respaldo activado, este llegó a ejecutarse y restaura el dispositivo nuevo desde él. Es "mejor esfuerzo", tal como dice D-17 (§6.7).
- **Riesgo regulatorio de la categoría Finanzas.** Play exige cuenta de **organización** a quien ofrece "productos y servicios financieros" ([F-05](https://support.google.com/googleplay/android-developer/answer/13634885)). Apple pide que las apps de "money management" y de servicios financieros regulados las envíe la entidad que presta el servicio (3.2.1(viii), 5.1.1(ix) en [F-09](https://developer.apple.com/app-store/review/guidelines/)). Un registro manual de gastos **no presta** servicios financieros, pero la redacción oficial es ambigua (**pendiente de verificar**). En M4, con integración bancaria, este riesgo se vuelve un requisito casi seguro (§2.3, §7, §10.5).

### 1.2 Checklist previo a publicar (M1)

Estado inicial: todo **pendiente** (hoy solo hay documentación). "Titular" = la persona u organización titular de las cuentas de desarrollador (decisión abierta DA-04).

| # | Ítem | Estado | Dueño | Fuente (consultado 2026-12-10) |
|---|---|---|---|---|
| C-01 | Decidir tipo de cuenta (personal u organización) y nombre del vendedor en ambas tiendas | pendiente | Coordinador + Titular | [F-05](https://support.google.com/googleplay/android-developer/answer/13634885), [F-07](https://developer.apple.com/programs/enroll/) |
| C-02 | Crear la cuenta de Google Play Console (US$25, pago único) y verificar identidad | pendiente | Titular | [F-04](https://support.google.com/googleplay/android-developer/answer/6112435) |
| C-03 | Solo cuenta personal: verificar acceso a un dispositivo Android con la app Play Console | pendiente | Titular | [F-04](https://support.google.com/googleplay/android-developer/answer/6112435) |
| C-04 | Inscribirse en Apple Developer Program (99 USD por año de membresía; el precio puede variar por región) | pendiente | Titular | [F-07](https://developer.apple.com/programs/enroll/) |
| C-05 | Si es organización: obtener número D-U-N-S y sitio web funcional con dominio propio | pendiente | Titular | [F-05](https://support.google.com/googleplay/android-developer/answer/13634885), [F-07](https://developer.apple.com/programs/enroll/) |
| C-06 | Declarar el estado de comerciante (*trader status*): DSA de la UE en Apple y "trader status" en Play | pendiente | Titular | [F-08](https://developer.apple.com/news/upcoming-requirements/), [F-06](https://support.google.com/googleplay/android-developer/answer/13628312) |
| C-07 | Publicar la política de privacidad en una URL pública, no geobloqueada y que no sea PDF | pendiente | Frente 4 | [F-52](https://support.google.com/googleplay/android-developer/answer/10144311) |
| C-08 | Publicar la URL de soporte con información de contacto real | pendiente | Frente 4 + Titular | [F-42](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |
| C-09 | Enlace a la política de privacidad dentro de la app (pantalla DAT-03) | pendiente | Frente 1 | [F-52](https://support.google.com/googleplay/android-developer/answer/10144311), [F-09](https://developer.apple.com/app-store/review/guidelines/) 5.1.1(i) |
| C-10 | `targetSdkVersion` ≥ 36 (Android 16) en el AAB | pendiente | Frente 3 | [F-01](https://support.google.com/googleplay/android-developer/answer/11926878) |
| C-11 | Publicar como AAB con Play App Signing | pendiente | Frente 3 | [F-51](https://developer.android.com/guide/app-bundle), [F-50](https://support.google.com/googleplay/android-developer/answer/9842756) |
| C-12 | Compatibilidad con páginas de memoria de 16 KB (verificar el AAB) | pendiente | Frente 3 | [F-54](https://developer.android.com/guide/practices/page-sizes) |
| C-13 | Compilar iOS con Xcode 26 o posterior y el SDK de iOS 26 | pendiente | Frente 3 | [F-08](https://developer.apple.com/news/upcoming-requirements/) |
| C-14 | Privacy manifest con las "required reason APIs" declaradas; cero avisos de Apple tras la subida | pendiente | Frente 3 | [F-22](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api), [F-21](https://docs.expo.dev/guides/apple-privacy/) |
| C-15 | `ITSAppUsesNonExemptEncryption` = NO (Arquitectura confirma que no hay SQLCipher en el MVP) | pendiente | Frente 3 + Frente 4 | [F-24](https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations), [F-25](https://developer.apple.com/documentation/bundleresources/information-property-list/itsappusesnonexemptencryption) |
| C-16 | Permisos mínimos: bloquear los que trae la plantilla de Expo y no se usan | pendiente | Frente 3 | [F-27](https://docs.expo.dev/guides/permissions/), [F-59](#f-59) |
| C-17 | Configurar el respaldo (`allowBackup` explícito, reglas de inclusión/exclusión, exclusión de las copias previas a migraciones, aviso a partir de ~20 MB) | pendiente | Frente 3 | [F-16](https://developer.android.com/identity/data/autobackup), [F-26](https://docs.expo.dev/versions/latest/config/app/) |
| C-18 | Auditoría de red: la build de release no envía datos de usuario fuera del dispositivo | pendiente | Frente 3 + Frente 4 | [F-12](https://support.google.com/googleplay/android-developer/answer/10787469), [F-13](https://developer.apple.com/app-store/app-privacy-details/) |
| C-19 | Formulario Data safety de Play (sin recopilación ni compartición, más preguntas de eliminación) | pendiente | Frente 4 | [F-12](https://support.google.com/googleplay/android-developer/answer/10787469), [F-53](https://support.google.com/googleplay/android-developer/answer/13327111) |
| C-20 | App Privacy en App Store Connect: "No, we do not collect data from this app" | pendiente | Frente 4 | [F-14](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy) |
| C-21 | Declaración de funciones financieras en Play | pendiente | Frente 4 | [F-10](https://support.google.com/googleplay/android-developer/answer/13849271) |
| C-22 | Cuestionario de clasificación de contenido IARC (Play) | pendiente | Frente 4 | [F-48](https://support.google.com/googleplay/android-developer/answer/9859655) |
| C-23 | Cuestionario de clasificación por edad de Apple (sistema nuevo 4+/9+/13+/16+/18+) | pendiente | Frente 4 | [F-46](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions), [F-08](https://developer.apple.com/news/upcoming-requirements/) |
| C-24 | Público objetivo en Play (18 años o más; fuera de Families) y declaración de anuncios | pendiente | Frente 4 | [F-49](https://support.google.com/googleplay/android-developer/answer/9867159) |
| C-25 | Fichas de tienda: textos, icono, gráfico de funciones y capturas en los tamaños vigentes | pendiente | Frente 1 + Frente 4 | [F-41](https://support.google.com/googleplay/android-developer/answer/9859152), [F-40](https://support.google.com/googleplay/android-developer/answer/9866151), [F-43](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information), [F-44](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications) |
| C-26 | Búsqueda de marca del nombre "Finance Girl" | pendiente | Titular | [F-09](https://developer.apple.com/app-store/review/guidelines/) 4.1, 5.2.1 |
| C-27 | Prueba interna (Play y TestFlight) completada con los criterios de §4.4 | pendiente | Coordinador | [F-31](https://support.google.com/googleplay/android-developer/answer/9845334), [F-32](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview) |
| C-28 | Cuenta personal: prueba cerrada con ≥12 testers durante 14 días consecutivos y "Apply for production" aprobado | pendiente | Coordinador + Titular | [F-03](https://support.google.com/googleplay/android-developer/answer/14151465) |
| C-29 | Pruebas de respaldo y restauración (Android `bmgr`, iOS con respaldo real) | pendiente | Frente 3 | [F-17](https://developer.android.com/identity/data/testingbackup) |
| C-30 | (Opcional) Etiquetas de accesibilidad de Apple tras auditar las tareas comunes | pendiente | Frente 1 + Frente 4 | [F-45](https://developer.apple.com/help/app-store-connect/manage-app-accessibility/overview-of-accessibility-nutrition-labels) |
| C-31 | Credenciales EAS (keystore de subida y certificados de iOS) respaldadas fuera del repositorio | pendiente | Frente 3 | [F-37](https://docs.expo.dev/app-signing/app-credentials/) |

---

## 2. Cuentas de desarrollador

### 2.1 Google Play Console

Fuentes: [F-04](https://support.google.com/googleplay/android-developer/answer/6112435), [F-05](https://support.google.com/googleplay/android-developer/answer/13634885), [F-06](https://support.google.com/googleplay/android-developer/answer/13628312), [F-03](https://support.google.com/googleplay/android-developer/answer/14151465). Consultado 2026-12-10.

| Aspecto | Cuenta personal | Cuenta de organización |
|---|---|---|
| Costo | US$25, pago único. No acepta tarjetas prepago. Si los datos no son válidos, la tarifa no se reembolsa (F-04) | Igual (F-04) |
| Requisitos de quien registra | Cuenta de Google y 18 años o más (F-04) | Igual, más D-U-N-S obligatorio (F-05). Tramitarlo con Dun & Bradstreet es gratis (F-05) |
| Verificación de identidad | Nombre y dirección legales desde el perfil de pagos, a verificar. Correos y teléfonos se verifican con un código de un solo uso. Google puede pedir un documento oficial y una tarjeta de crédito a nombre legal (F-04, F-06) | Nombre y dirección de la organización (perfil de pagos), D-U-N-S, sitio web y teléfonos con verificación OTP (F-06) |
| Datos públicos en Google Play | Nombre de desarrollador, **nombre legal**, país y correo de desarrollador. Teléfono solo si es comerciante. **Dirección completa si se monetiza** (F-06) | Nombre de desarrollador, nombre legal, **D-U-N-S**, **dirección legal**, correo y teléfono de desarrollador (F-06) |
| Antes de publicar | **Prueba cerrada con ≥12 testers inscritos durante 14 días consecutivos** (cuentas creadas después del 2023-11-13), más verificación de un dispositivo Android con la app Play Console (F-03, F-04) | F-03 no lo exige para organizaciones (**pendiente de verificar** que no aplique) |
| Obligatoria para | — | Quien ofrezca "productos y servicios financieros, incluidos banca, préstamos, compraventa de acciones, fondos de inversión", además de billeteras y exchanges de cripto, apps de salud, apps con `VpnService` y apps gubernamentales (F-05) |

Detalle del requisito de prueba para cuentas personales nuevas ([F-03](https://support.google.com/googleplay/android-developer/answer/14151465), consultado 2026-12-10):

- Aplica a cuentas personales creadas después del 2023-11-13.
- Exige una prueba cerrada con al menos 12 testers inscritos durante 14 días. Según las FAQ, "los 14 días deben ser consecutivos": si un tester se da de baja y vuelve, su conteo empieza de nuevo.
- Mientras no se cumpla, *Production* y *Pre-registration* quedan deshabilitados.
- Después se pulsa **"Apply for production"** en el Dashboard. El formulario tiene tres partes: la prueba cerrada, la app y la preparación para producción. Pide resumir el feedback de los testers y explicar cómo se recogió.
- La revisión "suele tardar siete días o menos". Si la app necesita más pruebas, F-03 menciona como posibles motivos "menos de 12 testers inscritos" y "poca participación de los testers".

### 2.2 Apple Developer Program

Fuente: [F-07](https://developer.apple.com/programs/enroll/), consultado 2026-12-10.

| Aspecto | Individual | Organización |
|---|---|---|
| Costo | **99 USD por año de membresía**. "Los precios pueden variar por región" y se cobran en moneda local. Hay exenciones para ONG, instituciones educativas y gobierno (F-07) | Igual |
| Requisitos | Apple Account con verificación en dos pasos y mayoría de edad en la región. Nombre legal personal. Correo, teléfono y dirección (no se aceptan apartados postales) (F-07) | Entidad legal capaz de contratar (no se aceptan nombres comerciales, DBA ni sucursales). Autoridad legal para obligar a la organización. **D-U-N-S**. Correo del dominio de la organización. **Sitio web público y funcional** con dominio propio (F-07) |
| Nombre del vendedor en el App Store | **El nombre legal de la persona** (F-07) | El nombre de la organización (F-07) |
| Advertencia | Usar alias o nombre comercial como nombre o apellido retrasa la aprobación (F-07) | — |

Reglas de Apple relevantes para el tipo de cuenta en una app de finanzas ([F-09](https://developer.apple.com/app-store/review/guidelines/), consultado 2026-12-10):

- **5.1.1(ix):** las apps "que prestan servicios en campos altamente regulados (como banca y servicios financieros…)" deben enviarse "por una entidad legal que preste los servicios, y no por un desarrollador individual".
- **3.2.1(viii):** las apps "usadas para trading financiero, inversión o *money management* deberían ser enviadas por la institución financiera que presta dichos servicios".

### 2.3 Implicaciones y recomendación (decisión abierta DA-04)

1. **Si la titular es una persona sin empresa:** las cuentas personal (Play) e individual (Apple) son viables para el MVP, porque el MVP **no presta** servicios financieros: no mueve dinero, no da crédito, no asesora y no gestiona fondos de terceros. Consecuencias:
   - (a) Prueba cerrada obligatoria en Play (§4).
   - (b) El **nombre legal** de la persona aparecerá públicamente como vendedor en Apple y como nombre legal en Play (F-06, F-07). Es una cuestión de privacidad de la titular que debe aceptarse de forma explícita.
   - (c) Hay riesgo de que la revisión interprete "money management" o "financial products and services" de forma amplia (**pendiente de verificar**; ver §7).
2. **Si existe o existirá una entidad legal:** conviene usar cuenta de organización desde el principio. Elimina la prueba cerrada de F-03 (**pendiente de verificar**), muestra la marca o razón social como vendedor y deja el camino preparado para M4 (integración bancaria). Requiere D-U-N-S, dominio y sitio web.
3. **Migración posterior:** no se verificó si una cuenta personal de Play puede convertirse en cuenta de organización, ni el procedimiento para transferir la app entre cuentas (**pendiente de verificar**). Si se prevé M4 con banca, este punto pesa a favor de empezar como organización.

**Decisiones abiertas:** tipo de cuenta en cada tienda y nombre del vendedor/desarrollador (DA-04, §11).

---

## 3. Requisitos técnicos vigentes

### 3.1 Android / Google Play

| Requisito | Valor vigente | Fuente (consultado 2026-12-10) |
|---|---|---|
| Nivel de API objetivo para apps nuevas y actualizaciones | **Android 16 (API 36) o superior** desde el **2026-08-31**. La prórroga posible llegaba hasta el 2026-11-01 y **ya venció** a fecha de hoy | [F-01](https://support.google.com/googleplay/android-developer/answer/11926878), [F-02](https://developer.android.com/google/play/requirements/target-sdk) |
| Apps existentes (disponibilidad para usuarios nuevos) | Deben apuntar a API 35 o superior para seguir visibles en versiones de Android más nuevas | [F-01](https://support.google.com/googleplay/android-developer/answer/11926878) |
| Formato | **Android App Bundle (AAB)** obligatorio para apps nuevas "desde agosto de 2021" | [F-51](https://developer.android.com/guide/app-bundle) |
| Firma | **Play App Signing.** Las apps nuevas se inscriben por defecto con claves generadas por Google. Google custodia la clave de firma; nosotros, la **clave de subida** (RSA de 2048 bits o más). Si se pierde la clave de subida, se puede pedir un "upload key reset" | [F-50](https://support.google.com/googleplay/android-developer/answer/9842756) |
| Páginas de memoria de 16 KB | Las apps que apuntan a Android 15 o superior deben soportar 16 KB en dispositivos de 64 bits. **Desde el 2027-02-01 no se podrán publicar actualizaciones** que no lo soporten. React Native incluye código nativo (`.so`), así que hay que verificarlo | [F-54](https://developer.android.com/guide/practices/page-sizes) |
| Expo SDK vigente | SDK 58: `targetSdkVersion` 36, `compileSdkVersion` 37, Android mínimo 7+ | [F-30](https://docs.expo.dev/versions/latest/) |

**Conclusión:** con Expo SDK 58 (D-18, "SDK estable vigente") se cumple el nivel de API objetivo sin configuración adicional. Hay que verificar en CI que el AAB final declare `targetSdkVersion` 36 y esté alineado a 16 KB, por ejemplo con `bundletool dump config --bundle=<aab> | grep alignment` (debe mostrar `PAGE_ALIGNMENT_16K` según F-54).

**Vigilancia anual:** el requisito de nivel de API cambia cada año. Hay que revisar F-01 en cada ciclo; la fecha de 2026 fue el 31 de agosto.

### 3.2 iOS / App Store

| Requisito | Valor vigente | Fuente (consultado 2026-12-10) |
|---|---|---|
| Xcode/SDK para subir a App Store Connect | **Xcode 26 o posterior con el SDK de iOS 26**, desde el **2026-04-28** | [F-08](https://developer.apple.com/news/upcoming-requirements/) |
| Versión mínima de iOS a la que puede apuntar la app | **iOS 13 o posterior**, desde el **2026-09-09** | [F-08](https://developer.apple.com/news/upcoming-requirements/) |
| Expo SDK 58 | iOS mínimo 16.4+, Xcode 26.4+ (cumple ambos requisitos) | [F-30](https://docs.expo.dev/versions/latest/) |
| Privacy manifest y required reason APIs | **Desde el 2024-05-01**, App Store Connect **no acepta** apps que no describan en su privacy manifest el uso de required reason APIs, incluidas las de SDK de terceros | [F-22](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api), [F-08](https://developer.apple.com/news/upcoming-requirements/) |
| Cifrado de exportación | Clave `ITSAppUsesNonExemptEncryption` en Info.plist. NO = la app (incluidas sus librerías) no usa cifrado o solo usa cifrado exento. Si falta la clave, App Store Connect hace el cuestionario en **cada** subida | [F-25](https://developer.apple.com/documentation/bundleresources/information-property-list/itsappusesnonexemptencryption), [F-24](https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations) |

#### 3.2.1 Privacy manifest (`PrivacyInfo.xcprivacy`) con Expo

- **Qué es una "required reason API":** según F-21, la lista incluye UserDefaults, *file timestamp*, *system boot time*, *disk space* y *active keyboard*. Apple la considera abierta y puede ampliarla.
- **Cómo lo gestiona Expo** ([F-21](https://docs.expo.dev/guides/apple-privacy/), consultado 2026-12-10):
  - Los paquetes del SDK de Expo que usan estas APIs traen su propio `PrivacyInfo`.
  - Apple no siempre interpreta bien los `PrivacyInfo` de dependencias estáticas de CocoaPods. Por eso puede hacer falta declarar los motivos en la app con `expo.ios.privacyManifests` en `app.json`, que se vuelca a `PrivacyInfo.xcprivacy` durante el prebuild ([F-26](https://docs.expo.dev/versions/latest/config/app/)).
  - Apple **envía un correo a los pocos minutos de la subida** si falta algún motivo. F-21 recomienda probar con una subida a TestFlight.
- **Códigos de motivo probablemente aplicables** (texto oficial en [F-23](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitypereasons), consultado 2026-12-10):

| Categoría | Código | Significado oficial (resumen) |
|---|---|---|
| `NSPrivacyAccessedAPICategoryUserDefaults` | `CA92.1` | Leer y escribir información accesible solo para la propia app |
| `NSPrivacyAccessedAPICategoryFileTimestamp` | `C617.1` | Metadatos de archivos dentro del contenedor de la app, de su App Group o de su contenedor CloudKit |
| `NSPrivacyAccessedAPICategorySystemBootTime` | `35F9.1` | Medir el tiempo transcurrido entre eventos de la app o hacer cálculos de temporizadores |
| `NSPrivacyAccessedAPICategoryDiskSpace` | `E174.1` | Comprobar si hay espacio suficiente para escribir archivos, con un comportamiento observable por la usuaria |

  **Pendiente de verificar:** qué categorías usa realmente el binario con React Native y Expo SDK 58. Se confirma con (a) los `PrivacyInfo.xcprivacy` en `node_modules/*/ios` y (b) la ausencia de correo de Apple tras la primera subida a TestFlight. No se deben declarar motivos que no correspondan: F-22 exige que reflejen el uso real.
- **Datos recopilados en el manifest:** coherente con §6, sin tracking y sin tipos de datos recopilados en el MVP.

Propuesta para el Frente 3 (fragmento de `app.json`; los valores definitivos se confirman con la primera subida):

```json
{
  "expo": {
    "ios": {
      "config": { "usesNonExemptEncryption": false },
      "privacyManifests": {
        "NSPrivacyAccessedAPITypes": [
          {
            "NSPrivacyAccessedAPIType": "NSPrivacyAccessedAPICategoryUserDefaults",
            "NSPrivacyAccessedAPITypeReasons": ["CA92.1"]
          }
        ]
      }
    }
  }
}
```

#### 3.2.2 Cifrado de exportación

- El MVP no implementa criptografía propia ni hace conexiones de red con datos de usuario. Según F-24, el cifrado del sistema operativo (p. ej. HTTPS con `URLSession`) suele estar exento. Recomendación: `ios.config.usesNonExemptEncryption: false` ([F-26](https://docs.expo.dev/versions/latest/config/app/)).
- **Decisión de Arquitectura: sin SQLCipher en el MVP.** Rompería la restauración mediante el respaldo del SO; la protección en reposo se confía a iOS Data Protection y al cifrado basado en archivos (FBE) de Android (ver [ARCHITECTURE](ARCHITECTURE.md)). Por tanto, `usesNonExemptEncryption: false` queda firme para M1.
- **Si en el futuro se adopta SQLCipher** (Expo SQLite lo soporta con `useSQLCipher`, [F-28](https://docs.expo.dev/versions/latest/sdk/sqlite/)), cambia el análisis: ese cifrado no es el del SO y podría no estar exento. Habría que revisarlo con la guía "Determine and upload app encryption documentation" enlazada desde F-24 antes de cambiar el valor.
- F-24 también menciona que con cifrado exento puede requerirse un informe anual de autoclasificación al gobierno de EE. UU. **Pendiente de verificar** si aplica cuando el único cifrado es el del SO.

---

## 4. Pruebas internas y distribución con EAS

### 4.1 Google Play: pistas de prueba

Fuente: [F-31](https://support.google.com/googleplay/android-developer/answer/9845334), consultado 2026-12-10.

| Pista | Límite de testers | Revisión | Cómo se unen |
|---|---|---|---|
| Interna | **Hasta 100** por app | "Puede no estar sujeta a las revisiones estándar de políticas o seguridad" | Lista de correos más enlace |
| Cerrada | Hasta 200 listas por cuenta, 50 listas por pista, **2.000 testers por lista**. Los Google Groups no tienen límite de tamaño | No especificado en F-31 | Listas de correo, Google Groups. El enlace de inscripción solo aparece cuando la app está "Published" |
| Abierta | Ilimitado por defecto, o un límite de **al menos 1.000** | No especificado | Pública, con enlace |

- **Exención:** las apps activas solo en la pista interna no necesitan completar Data safety ([F-12](https://support.google.com/googleplay/android-developer/answer/10787469)). Las pistas cerrada, abierta y de producción sí lo requieren.
- **Requisito para pasar a producción con una cuenta personal nueva:** ver §2.1 (12 testers, 14 días consecutivos, "Apply for production").

### 4.2 TestFlight

Fuentes: [F-32](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview), [F-33](https://developer.apple.com/testflight/). Consultado 2026-12-10.

| Tipo | Límite | Revisión |
|---|---|---|
| Interno | **Hasta 100** usuarios de App Store Connect con roles Account Holder, Admin, App Manager, Developer o Marketing | Sin Beta App Review |
| Externo | **Hasta 10.000** testers, por correo o **enlace público** (admite filtros por dispositivo o SO) | **El primer build** que se añade a un grupo pasa por App Review. Los siguientes "pueden no requerir revisión completa" |
| Vigencia del build | **90 días** | — |
| Información obligatoria para externos | Descripción de la beta, qué probar y correo de feedback | — |

### 4.3 Integración con EAS Build y EAS Submit

Fuentes: [F-34](https://docs.expo.dev/submit/android/), [F-35](https://docs.expo.dev/submit/ios/), [F-36](https://docs.expo.dev/eas/json/), [F-37](https://docs.expo.dev/app-signing/app-credentials/). Consultado 2026-12-10.

- **Perfiles de build:**
  - `distribution`: `store` para las tiendas o `internal` para instalar directamente.
  - `android.buildType`: `app-bundle` genera el `.aab`; `apk` genera el `.apk`.
  - `autoIncrement`: el valor por defecto es `false`.
  - `cli.appVersionSource`: `remote` (lo gestiona EAS) o `local`. Si se omite, el CLI avisa de que será obligatorio y usa `local` ([F-36](https://docs.expo.dev/eas/json/)).
- **Android con `eas submit`:**
  - Requiere la app ya creada en Play Console y una **clave de Google Service Account**.
  - Según F-34, el primer envío crea un release en la **pista interna** y no hace falta subir el primer build a mano.
  - Opciones del perfil: `track` (`production`, `beta`, `alpha`, `internal`); `releaseStatus` (`completed`, `draft`, `halted`, `inProgress`); `rollout` (de 0 a 1, solo con `inProgress`); `changesNotSentForReview` (por defecto `false`).
- **iOS con `eas submit`:**
  - Requiere cuenta de pago de Apple Developer, `bundleIdentifier`, `ascAppId` y una clave API de App Store Connect, que `eas credentials` puede generar.
  - Sube el binario a App Store Connect y aparece en **TestFlight** tras el procesamiento ("normalmente 10–15 minutos"). La publicación se envía después a revisión desde App Store Connect.
  - `eas build --auto-submit` encadena build y envío.
- **Credenciales:**
  - EAS firma con el keystore asociado a la app. Play App Signing es el modo por defecto. El keystore debe mantenerse privado y **no commitearse**.
  - En iOS hay un límite de 3 certificados de distribución por cuenta, y los perfiles de aprovisionamiento caducan a los 12 meses ([F-37](https://docs.expo.dev/app-signing/app-credentials/)).

Propuesta de `eas.json` para el Frente 3 (valores marcados `<…>` pendientes):

```json
{
  "cli": { "appVersionSource": "remote" },
  "build": {
    "preview":    { "distribution": "internal" },
    "production": { "distribution": "store", "autoIncrement": true,
                    "android": { "buildType": "app-bundle" } }
  },
  "submit": {
    "internal":   { "android": { "track": "internal", "releaseStatus": "completed" },
                    "ios": { "ascAppId": "<pendiente>" } },
    "closed":     { "android": { "track": "alpha", "releaseStatus": "completed" } },
    "production": { "android": { "track": "production", "releaseStatus": "draft" },
                    "ios": { "ascAppId": "<pendiente>" } }
  }
}
```

**Nota:** en el perfil `production` se usa `releaseStatus: "draft"` para terminar el lanzamiento a mano en Play Console, como describe F-34. Que `alpha` sea la pista cerrada por defecto en Play Console es **pendiente de verificar** al crear la app; si se usa otra pista cerrada con nombre propio, hay que ajustar `track`.

### 4.4 Plan propuesto de pruebas para el MVP (M1)

Está basado en los requisitos verificados. Las duraciones totales son **(estimación)**.

| Fase | Plataformas | Testers | Duración | Objetivo |
|---|---|---|---|---|
| A. Interna | Play: pista interna (≤100). iOS: TestFlight interno (≤100) | 3–8 personas del equipo | 1 semana (estimación) | Humo, instalación limpia, EJ-01 en dispositivo real, auditoría de red y respaldo |
| B. Cerrada | Play: prueba cerrada. iOS: TestFlight externo (el primer build pasa por Beta App Review) | **Reclutar 20 en Play** para no bajar de **12 inscritos continuos** (F-03). iOS: 10–20 | **21 días** (≥14 consecutivos exigidos, con margen por bajas que reinician el conteo) | Uso real, feedback documentado para el formulario "Apply for production" |
| C. Solicitud y revisión | Play: "Apply for production" (≤7 días habituales, F-03). Apple: App Review (habitualmente ≥50 % en menos de 24 h y 90 % en menos de 48 h, [F-57](https://developer.apple.com/distribute/app-review/)) | — | 1–2 semanas (estimación) | Aprobación |

Total de calendario de tiendas en M1: **unas 5 semanas (estimación)**. Esto debe reflejarse en [ROADMAP](ROADMAP.md) (ver Discrepancias).

**Cómo recoger el feedback** (lo pide el formulario de F-03):
- Un formulario (o correo) con preguntas por historia (CTA, MOV, BUS, PAN, DAT).
- Un registro de incidencias fechado.
- Evidencia de que los testers usaron todas las funciones (lista de tareas guiada).

**Criterios de salida de la fase B (todos obligatorios):**
1. Cero fallos (*crash*) reproducibles en los flujos de las historias MOV-01…MOV-06, CTA-01…CTA-05, PAN-01…PAN-05, DAT-01…DAT-04.
2. EJ-01 (D-08) verificado en un dispositivo Android y uno iOS. Las cifras del panel coinciden con las listas del historial (D-11, PAN-05).
3. La exportación CSV (DAT-02) se abre correctamente en al menos una hoja de cálculo en cada plataforma, mediante la hoja de compartir.
4. El borrado total de datos (DAT-03) deja la app en estado de primera ejecución.
5. **Auditoría de red:** con un proxy o el inspector de red, la build de release no envía datos de usuario a ningún host (condición de §6.3).
6. **Respaldo y restauración:**
   - Android: prueba de nube y prueba D2D con los scripts `bmgr` de [F-17](https://developer.android.com/identity/data/testingbackup).
   - iOS: respaldo y restauración real (iCloud u ordenador) en un dispositivo de prueba, con todos los datos intactos (§6.7).
   - En ambas, migración correcta si el respaldo es de una versión de esquema anterior (D-16, `PRAGMA user_version`).
7. Accesibilidad (D-20): todas las tareas comunes completadas con TalkBack y VoiceOver y con texto grande. Hallazgos críticos en 0.
8. En Play, al menos 12 testers inscritos de forma continua durante 14 días (F-03), con feedback resumido.
9. Sin avisos de Apple sobre el privacy manifest ni la exportación (§3.2).

---

## 5. Permisos

**Objetivo del MVP: ningún permiso peligroso ni sensible.**
- Sin cámara, ubicación, contactos, notificaciones ni almacenamiento compartido.
- Sin claves `NS*UsageDescription` en iOS. Si una librería añade alguna por defecto, se elimina o se justifica (`ios.infoPlist`, [F-27](https://docs.expo.dev/guides/permissions/)).

### 5.1 Permisos que trae Expo por defecto en Android

Inspección de la plantilla oficial de prebuild `expo-template-bare-minimum@58.0.38` ([F-59](#f-59)), `AndroidManifest.xml`:

| Permiso | Comentario en la plantilla | Recomendación MVP |
|---|---|---|
| `INTERNET` | — | **Mantener** por ahora: es un permiso normal y lo necesitan las herramientas de desarrollo. Valorar bloquearlo en release si la auditoría (§4.4) confirma que nada lo usa. **Pendiente** de decisión del Frente 3 |
| `SYSTEM_ALERT_WINDOW` | "OPTIONAL PERMISSIONS, REMOVE WHATEVER YOU DO NOT NEED" | **Bloquear** |
| `VIBRATE` | Opcional | Bloquear salvo que Producto use vibración háptica |
| `READ_EXTERNAL_STORAGE` (`maxSdkVersion` 32) | Opcional | **Bloquear**: la exportación usa la hoja de compartir |
| `WRITE_EXTERNAL_STORAGE` (`maxSdkVersion` 32) | Opcional | **Bloquear** |

- **Cómo quitarlos:** `android.blockedPermissions` en `app.json` es "la única forma de quitar permisos que vienen de los manifiestos de paquetes" ([F-27](https://docs.expo.dev/guides/permissions/), [F-26](https://docs.expo.dev/versions/latest/config/app/)).
- **`android.permissions`:** sirve solo para **añadir** permisos.
- **Verificación:** inspeccionar el manifiesto fusionado del AAB de release y comprobar que la build de desarrollo sigue funcionando.

```json
{
  "expo": {
    "android": {
      "blockedPermissions": [
        "android.permission.SYSTEM_ALERT_WINDOW",
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE",
        "android.permission.VIBRATE"
      ]
    }
  }
}
```

### 5.2 Exportar CSV sin permisos de almacenamiento

- `expo-sharing` comparte un archivo local con la hoja de compartir del sistema (`Sharing.shareAsync(url, { mimeType, UTI })`). Su documentación **no menciona permisos** de Android ni de iOS ([F-29](https://docs.expo.dev/versions/latest/sdk/sharing/), consultado 2026-12-10).
- **Recomendación:**
  - Generar el CSV en el **directorio de caché** de la app y borrarlo después de compartirlo.
  - Ventajas: no requiere permisos, la caché queda fuera de Auto Backup ([F-16](https://developer.android.com/identity/data/autobackup)) y de iCloud Backup ([F-18](https://developer.apple.com/documentation/foundation/optimizing-your-app-s-data-for-icloud-backup)), y no deja copias residuales de datos financieros.
  - En iOS, `mimeType` determina la extensión que se añade. Conviene usar `text/csv` y probar que no aparezca una doble extensión del tipo `.csv.csv` (F-29 describe ese comportamiento).
- **Privacidad:** la exportación la inicia la usuaria y el destino lo elige ella. Según las definiciones de Play, una transferencia "basada en una acción concreta iniciada por la usuaria, en la que esta espera razonablemente que los datos se compartan" no cuenta como compartir ([F-12](https://support.google.com/googleplay/android-developer/answer/10787469)).

---

## 6. Tratamiento de datos y privacidad

### 6.1 Inventario de datos (MVP)

| Dato | Origen | Dónde se guarda | ¿Sale del dispositivo por acción de la app? | Notas |
|---|---|---|---|---|
| Cuentas: nombre, tipo, moneda, saldo inicial, `opening_date`, límite de crédito opcional | Usuaria | SQLite local (D-16) | No | Dato financiero |
| Instituciones (nombre) | Usuaria | SQLite local | No | D-14 |
| Movimientos: tipo, monto, fecha, cuenta(s), categoría, comercio, nota o descripción, enlaces de reembolso | Usuaria | SQLite local | No | Dato financiero. El texto libre puede contener datos personales de terceros |
| Categorías y comercios | Usuaria y valores predefinidos | SQLite local | No | — |
| Preferencias (moneda por defecto, onboarding hecho) | Usuaria | SQLite o almacenamiento de preferencias | No | — |
| Metadatos técnicos (`created_at`, `updated_at`, `user_version`) | App | SQLite local | No | — |
| Archivo CSV exportado | App, a petición de la usuaria | Caché temporal (§5.2) | **Solo** si la usuaria lo comparte, al destino que ella elija | Iniciado por la usuaria |
| Respaldo del SO | Sistema operativo | Cuenta de Google o iCloud de la usuaria | Lo hace el SO, no la app | §6.7 |

Datos que **no** se tratan en el MVP: identificadores de dispositivo o publicidad, ubicación, contactos, credenciales bancarias, analítica y registros de fallos remotos.

### 6.2 Definiciones oficiales de "recopilar"

- **Google Play** ([F-12](https://support.google.com/googleplay/android-developer/answer/10787469), consultado 2026-12-10):
  - "Recopilar" significa transmitir datos **fuera del dispositivo**.
  - Los datos "procesados solo localmente en el dispositivo y no enviados fuera de él" no cuentan.
  - Se incluye lo que transmitan **librerías o SDK** de la app.
  - Las transferencias a un **proveedor de servicios** que procesa los datos por cuenta del desarrollador no cuentan como "compartir", pero sí como recopilación.
  - El procesamiento **efímero** (en memoria, solo lo necesario para la solicitud) tiene su propio tratamiento.
- **Apple** ([F-13](https://developer.apple.com/app-store/app-privacy-details/), consultado 2026-12-10):
  - "Recopilar" es "transmitir datos fuera del dispositivo de forma que tú o tus socios terceros podáis acceder a ellos durante más tiempo del necesario para atender la solicitud en tiempo real".
  - "Los datos procesados solo en el dispositivo no se 'recopilan' y no necesitan declararse".
  - Hay que incluir lo que recopilen los SDK de terceros.

### 6.3 Google Play: formulario Data safety

Obligatorio para cualquier app con pistas cerrada, abierta o de producción, **aunque no recopile nada**, y exige una política de privacidad ([F-12](https://support.google.com/googleplay/android-developer/answer/10787469)). Todos los desarrolladores deben responder además las **preguntas de eliminación de datos** ([F-53](https://support.google.com/googleplay/android-developer/answer/13327111)).

Respuestas propuestas para el MVP, **condicionadas** a la auditoría de red de §4.4:

| Pregunta | Respuesta MVP | Motivo |
|---|---|---|
| ¿La app recopila o comparte alguno de los tipos de datos de usuario requeridos? | **No** | Todo se procesa y guarda en el dispositivo. La exportación CSV la inicia la usuaria. El respaldo lo hace el SO, no la app |
| Cifrado en tránsito y mecanismo de solicitud de eliminación | Solo se preguntan si hay recopilación. Si el formulario los muestra, responder según la realidad: la app permite **borrar todos los datos locales** (DAT-03) | F-12 |
| Preguntas de eliminación de datos y de cuenta | La app **no permite crear cuentas**, así que el requisito de eliminación de cuenta no aplica (F-53 lo limita a apps que permiten crear una cuenta). Las preguntas se responden igualmente | F-53 |
| URL de la política de privacidad | Obligatoria | F-12, F-52 |

**Condiciones para mantener "No recopila":**
1. Sin SDK de analítica, publicidad ni errores remotos.
2. Sin fuentes, imágenes ni configuración cargadas desde la red con datos de usuario.
3. Sin actualizaciones OTA. Arquitectura confirma que **no habrá EAS Update (`expo-updates`) en el MVP**. Si se añade más adelante, hay que auditar qué envía antes de mantener esta respuesta.
4. Ninguna librería de gráficas que haga llamadas de red. Esto entra en el spike de M0 (D-18).

**Respaldo del SO:** F-12 no menciona Android Auto Backup. Su única referencia a respaldos es una FAQ: si la usuaria sube sus datos a Google Drive o Dropbox, la app no accede a ellos y rigen los términos del proveedor, la app "no necesita declarar la recopilación". La interpretación de este frente es que el respaldo del SO, cifrado y fuera del acceso del desarrollador, no es una recopilación de la app. **Pendiente de verificar** con soporte de Play si se quiere certeza.

**Observabilidad del MVP (decisión del Frente 4, alineada con Arquitectura):**
- **Sin Sentry ni ningún SDK de errores remotos en el MVP.** Así se mantienen las respuestas "no recopila" y "Data Not Collected", y se cumple D-16.
- **Log local sin datos personales** que la usuaria puede exportar a mano por la hoja de compartir. Es una transferencia iniciada por la usuaria, igual que el CSV (§5.2), así que no cuenta como recopilación según F-12. Condición: el log no debe contener montos, notas, nombres de cuentas, comercios ni instituciones. La app debe mostrar el contenido o avisar de qué incluye antes de compartirlo.
- **Informes de fallos de las propias tiendas** (Android vitals en Play Console, Xcode Organizer y App Store Connect). Los recoge el sistema operativo según la configuración de diagnóstico de la usuaria, no un SDK de la app. Que no afecten a Data safety ni a App Privacy es la interpretación de este frente: **pendiente de verificar**. No se consultaron fuentes oficiales sobre su alcance exacto.

**Qué cambiaría con un SDK de errores (p. ej. Sentry, solo opt-in y no antes de una decisión del coordinador):**
- Hay recopilación en "App info and performance", en *Crash logs* y *Diagnostics* ([F-12](https://support.google.com/googleplay/android-developer/answer/10787469)), y probablemente en "Device or other IDs" si el SDK los envía (pendiente de verificar con la documentación del SDK).
- Si el proveedor actúa como **proveedor de servicios**, no hay "compartición".
- Hay que declarar el cifrado en tránsito, actualizar la política de privacidad y el privacy manifest del SDK en iOS, y asegurar que ningún *breadcrumb* ni mensaje de error incluya montos, notas ni nombres de comercios.
- Se recomienda que el envío sea **opcional** (opt-in) y desactivado por defecto.
- Esto contradice D-16 ("sin analítica de terceros en el MVP") si entra antes de M4, así que necesita una decisión del coordinador. Aunque sea opt-in, hay que declararlo en ambas tiendas, porque la recopilación es posible.

**Qué cambia en M4 (sincronización con cuenta):** ver §10.5.

### 6.4 Apple: App Privacy ("nutrition labels")

- En App Store Connect, App Privacy, Get Started, se elige **"No, we do not collect data from this app"** y no hacen falta más preguntas. Pueden editarlo los roles Account Holder, Admin y App Manager. La **URL de la política de privacidad es obligatoria** para todas las apps ([F-14](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy), consultado 2026-12-10).
- El resultado público es la etiqueta **"Data Not Collected"** ([F-15](https://www.apple.com/privacy/labels/), consultado 2026-12-10).
- **Condiciones:** las mismas de §6.3. Los datos solo en el dispositivo no se declaran ([F-13](https://developer.apple.com/app-store/app-privacy-details/)). Las respuestas se dan a nivel de app y deben actualizarse si cambian las prácticas ([F-14](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy)).
- **Con Sentry u otro SDK similar (no en el MVP):** Diagnostics, *Crash Data* y *Performance Data* ([F-13](https://developer.apple.com/app-store/app-privacy-details/)). Se indica si están vinculados a la identidad (no deberían estarlo) y que no hay tracking.

### 6.5 Política de privacidad

**Requisitos verificados:**
- **Play** ([F-52](https://support.google.com/googleplay/android-developer/answer/10144311), consultado 2026-12-10):
  - Enlace en Play Console **y** enlace o texto **dentro de la app**.
  - Contenido mínimo: datos del desarrollador y un punto de contacto de privacidad; tipos de datos accedidos, recopilados, usados y compartidos; manejo seguro; política de retención y eliminación; etiquetado claro como "política de privacidad".
  - URL activa, pública, **no geobloqueada y que no sea PDF**.
- **Apple** (5.1.1(i), [F-09](https://developer.apple.com/app-store/review/guidelines/)):
  - Enlace en los metadatos de App Store Connect **y** dentro de la app, de fácil acceso.
  - Debe explicar qué datos se recopilan y cómo; la protección equivalente por parte de terceros; la retención y eliminación; y cómo revocar el consentimiento o pedir el borrado.

**Borrador para el MVP (español).** Los campos `[…]` dependen de decisiones abiertas (§11).

> **Política de privacidad de Finance Girl**
> Última actualización: [AAAA-MM-DD] · Versión de la app a la que aplica: [1.0.0] y posteriores hasta nuevo aviso.
>
> **Quiénes somos.** Finance Girl es una aplicación desarrollada por [nombre legal del vendedor] ("nosotros"). Para cualquier consulta sobre privacidad, escríbenos a [correo de privacidad/soporte].
>
> **Resumen.** Finance Girl no recopila, no vende y no comparte tus datos. Todo lo que registras se guarda solo en tu dispositivo. No necesitas crear una cuenta y la app funciona sin conexión.
>
> **Qué datos maneja la app.** Los datos que tú introduces: cuentas (nombre, tipo, moneda, saldo inicial, institución), movimientos (tipo, monto, fecha, categoría, comercio y notas), categorías, comercios y tus preferencias (por ejemplo, la moneda por defecto). Estos datos se guardan en una base de datos local dentro del espacio privado de la app en tu dispositivo. No los enviamos a ningún servidor y no tenemos acceso a ellos.
>
> **Qué no hacemos.** No usamos herramientas de analítica ni de publicidad de terceros, no rastreamos tu actividad en otras apps o sitios web, no accedemos a tu ubicación, contactos, fotos ni cámara, y no nos conectamos a tu banco.
>
> **Exportación.** Si eliges exportar tus datos a un archivo CSV, el archivo se genera en tu dispositivo y se abre la hoja de compartir de tu sistema. Tú decides a qué app o servicio lo envías. A partir de ese momento, el tratamiento del archivo depende de ese destino y de su política de privacidad.
>
> **Copias de seguridad del sistema.** Si tienes activadas las copias de seguridad de tu sistema operativo (copia de seguridad de Google en Android, o iCloud o tu ordenador en iPhone), el sistema puede incluir los datos de la app en esa copia. Esas copias las gestionan Google o Apple bajo tu cuenta y según sus condiciones; nosotros no tenemos acceso a ellas. Puedes desactivarlas en los ajustes de tu dispositivo.
>
> **Seguridad.** Tus datos permanecen en el almacenamiento privado de la app, al que otras apps no pueden acceder. Te recomendamos proteger tu dispositivo con un bloqueo de pantalla (PIN, patrón, contraseña o biometría).
>
> **Conservación y eliminación.** Conservamos tus datos solo en tu dispositivo, mientras tú los mantengas. Puedes borrar todos tus datos en cualquier momento desde [Ajustes > Privacidad > Borrar todos los datos]. Desinstalar la app también elimina sus datos del dispositivo. Las copias de seguridad del sistema que ya existan se gestionan desde los ajustes de tu cuenta de Google o Apple.
>
> **Menores.** Finance Girl no está dirigida a menores de [13/18] años.
>
> **Cambios.** Si cambiamos cómo funciona la app con tus datos (por ejemplo, si en el futuro ofrecemos sincronización opcional), actualizaremos esta política antes de publicar ese cambio, indicaremos la fecha de actualización y te lo informaremos dentro de la app.
>
> **Contacto.** [correo] · [dirección postal si la ley del país de lanzamiento lo exige].

- **Pendiente:** revisión legal según el país de lanzamiento (DA-01). Leyes de protección de datos locales y derechos ARCO/GDPR si aplica a la UE.
- **Coherencia:** el texto de privacidad dentro de la app (DAT-03 en [PRODUCT](PRODUCT.md)) debe ser un resumen fiel de esta política, con el enlace a la URL pública.

### 6.6 Borrado de datos

- **En la app (DAT-03):** "Borrar todos los datos", con confirmación. Elimina el archivo de la base de datos (con `-wal` y `-shm`) y las preferencias, y vuelve al onboarding.
- **Eliminación de cuenta (Play):** el requisito se aplica "si tu app permite a los usuarios crear una cuenta". En ese caso hacen falta una ruta en la app **y un enlace web** para solicitar la eliminación ([F-53](https://support.google.com/googleplay/android-developer/answer/13327111), consultado 2026-12-10). **No aplica al MVP** porque no hay cuentas, pero se completan las preguntas de eliminación de Data safety.
- **Eliminación de cuenta (Apple):** 5.1.1(v): "si tu app permite crear cuentas, también debes ofrecer la eliminación de la cuenta dentro de la app" ([F-09](https://developer.apple.com/app-store/review/guidelines/)). Vigente desde el 2022-06-30 ([F-08](https://developer.apple.com/news/upcoming-requirements/)). **No aplica al MVP.**

### 6.7 Respaldo del sistema operativo y conclusión para D-17

#### Dónde guarda Expo SQLite la base de datos

Inspección del código fuente oficial `expo-sqlite@58.0.18` ([F-59](#f-59)). La documentación ([F-28](https://docs.expo.dev/versions/latest/sdk/sqlite/)) no da la ruta concreta.

- **Android:** `defaultDatabaseDirectory = filesDir + "/SQLite"`. Es el dominio `file` de Auto Backup, en la ruta `SQLite`.
- **iOS:** `Documents/SQLite` (en tvOS usa Caches).

#### Android Auto Backup

Fuente: [F-16](https://developer.android.com/identity/data/autobackup), consultado 2026-12-10.

| Aspecto | Dato oficial |
|---|---|
| Qué incluye por defecto | Shared preferences, `getFilesDir()`, `getDatabasePath()`, `getExternalFilesDir()`. **Por tanto incluye `files/SQLite/`.** Excluye `getCacheDir()`, `getCodeCacheDir()` y `getNoBackupFilesDir()` |
| Límite | **25 MB por app y usuario**. Si se supera, se llama a `onQuotaExceeded()` y **no se respalda**. Solo se guarda el último respaldo. No cuenta en la cuota de Drive de la usuaria |
| Cuándo se respalda | Respaldo activado por la usuaria, al menos **24 h** desde el anterior, dispositivo inactivo y Wi-Fi (salvo que haya aceptado usar datos móviles). "En la práctica, aproximadamente cada noche, pero un dispositivo podría no respaldar nunca". Por defecto se ignoran las apps en primer plano |
| Cifrado | **Cifrado de extremo a extremo en Android 9 o superior** con el PIN, patrón o contraseña del dispositivo. Se puede **exigir**: `requireFlags="clientSideEncryption"` (reglas para Android 11 o inferior) o `disableIfNoEncryptionCapabilities="true"` en `<cloud-backup>` (Android 12 o superior). D2D sigue funcionando sin cifrado de nube |
| Cuándo se restaura | Al instalar la app (desde Play, durante la configuración del dispositivo o con `adb`), antes de que pueda abrirse. En el asistente de configuración la usuaria elige el conjunto de respaldo |
| Control | `android:allowBackup` (por defecto `true`). `android:fullBackupContent` para Android 11 o inferior. `android:dataExtractionRules` con `<cloud-backup>` y `<device-transfer>` para apps con API 31 o superior en Android 12 o superior. En algunos fabricantes, `allowBackup="false"` **no** desactiva la transferencia D2D en Android 12 o superior |
| Entre plataformas | `<cross-platform-transfer platform="ios">` solo desde **Android 16 QPR2** y con configuración explícita. **Fuera del alcance de M1** |

- **Expo:** `android.allowBackup` toma por defecto el valor de Android, que es `true` ([F-26](https://docs.expo.dev/versions/latest/config/app/)). El plugin `withAllowBackup` de `@expo/config-plugins@58.0.14` escribe `true` si no se configura nada, aunque la plantilla de prebuild trae `allowBackup="false"` ([F-59](#f-59)). **Recomendación:** fijarlo de forma explícita para que no dependa de valores por defecto.
- **Discrepancia oficial detectada:** la guía de pruebas ([F-17](https://developer.android.com/identity/data/testingbackup)) menciona un límite de "2 MB para respaldo en la nube" y "2 GB para D2D". F-16 dice 25 MB. Para planificar se usa el valor de la página principal (25 MB), y queda **pendiente de verificar**.
- **Tamaño esperado (estimación):** con aproximadamente 200–300 bytes por movimiento incluidos índices, 25 MB alcanzan para del orden de 80.000–120.000 movimientos. Es suficiente para el uso personal previsto en M1. Hay que medirlo en las pruebas.
- **Umbral de aviso (decisión de Arquitectura):** si la base supera **~20 MB**, la app avisa de que el respaldo del SO puede no incluirla y recomienda exportar a CSV. El margen frente a los 25 MB cubre las preferencias y los archivos `-wal` y `-shm`, que también cuentan en la cuota (F-16).

#### iOS

- **Qué excluye el respaldo:** iCloud Backup "excluye por defecto" `tmp` y `Library/Caches`. El resto del contenedor, incluido `Documents`, entra salvo que se marque `isExcludedFromBackup`, que Apple describe como una "guía", no una garantía ([F-18](https://developer.apple.com/documentation/foundation/optimizing-your-app-s-data-for-icloud-backup), consultado 2026-12-10).
- **Qué incluye:** "iCloud Backup incluye los datos de las apps que has descargado" ([F-19](https://support.apple.com/en-us/108770), consultado 2026-12-10).
- **Cuándo se respalda:** a diario, cuando el iPhone está conectado a la corriente, bloqueado y en Wi-Fi, si la usuaria activó "Back Up This iPhone". Si falta espacio en iCloud, el respaldo no se completa ([F-20](https://support.apple.com/guide/iphone/back-up-iphone-iph3ecf67d29/ios), consultado 2026-12-10 mediante el buscador; la página no se pudo leer completa con la herramienta). La usuaria puede excluir apps concretas del respaldo.
- **Respaldo en ordenador:** el respaldo con Finder o la app Dispositivos de Apple también incluye el contenedor de la app según la práctica habitual. Los detalles de cifrado del respaldo local quedan **pendientes de verificar** (la página F-20 no se pudo leer completa).
- **No verificado:** la cantidad de almacenamiento gratuito de iCloud y el comportamiento de la transferencia directa entre iPhones (Inicio rápido).

#### Conclusión práctica para D-17 (M1)

La base de datos **puede sobrevivir** a un cambio de dispositivo **dentro de la misma plataforma**, sin trabajo extra de la app, si se cumplen **todas** estas condiciones:

| Condición | Android | iOS |
|---|---|---|
| Respaldo del SO activado por la usuaria | Copia de seguridad de Google activada | iCloud Backup activado, o respaldo en ordenador |
| El respaldo llegó a ejecutarse después de los últimos cambios | Al menos 24 h, inactivo y Wi-Fi (aprox. cada noche) | Diario, con corriente, bloqueado y Wi-Fi |
| Cabe en la cuota | ≤25 MB (F-16), con las copias previas a migraciones excluidas. La app avisa a partir de ~20 MB | Espacio disponible en iCloud |
| La app no está excluida | `allowBackup=true` y la carpeta `SQLite` incluida | La usuaria no excluyó la app y no se usa `isExcludedFromBackup` en `Documents/SQLite` |
| Restauración | Asistente del dispositivo nuevo con el mismo conjunto de respaldo, o reinstalar desde Play en el mismo dispositivo | Restaurar el iPhone nuevo desde ese respaldo |

**No sobrevive:**
- (a) Al cambiar de Android a iOS o al revés.
- (b) Si el respaldo está desactivado o no llegó a ejecutarse.
- (c) Lo registrado desde el último respaldo (ventana de hasta un día o más).
- (d) Si la base supera la cuota.
- (e) Si la usuaria configura el dispositivo nuevo como nuevo.

Por eso D-17 acierta al tratarlo como "mejor esfuerzo, no garantizado". La **exportación CSV** es el único mecanismo bajo control de la app en M1.

**Recomendaciones para el Frente 3** (implementar en [ARCHITECTURE](ARCHITECTURE.md)):
1. Fijar `"android": { "allowBackup": true }` en `app.json`.
2. Añadir `dataExtractionRules` (Android 12 o superior) y `fullBackupContent` (Android 11 o inferior) mediante un config plugin:
   - Incluir solo `file/SQLite/` y las preferencias necesarias, sin cachés ni CSV temporales.
   - **Excluir la carpeta de copias previas a migraciones** que crea la app con `backupDatabaseAsync` (decisión de Arquitectura). Se usa `<exclude domain="file" path="<ruta de esa carpeta>"/>` en `<cloud-backup>` y en `<full-backup-content>`; según F-16, `<exclude>` prevalece sobre `<include>`. Así no se duplica la base ni se supera la cuota de 25 MB. La ruta exacta la define [ARCHITECTURE](ARCHITECTURE.md). Si está dentro de `files/SQLite/`, hace falta la exclusión explícita. Para D2D (`<device-transfer>`) también se recomienda excluirla: no aporta nada en el dispositivo nuevo.
   - En `<cloud-backup>`, `disableIfNoEncryptionCapabilities="true"`, para que los datos financieros solo suban a la nube si van cifrados de extremo a extremo.
   - En las reglas para Android 11 o inferior, `requireFlags="clientSideEncryption"`. F-16 advierte que estos requisitos impiden el respaldo en versiones anteriores y recomienda recursos alternativos para Android 8.1 o inferior. Como Expo SDK 58 admite Android 7 o superior (F-30), los dispositivos con Android 7.x–8.1 se quedarían sin respaldo en la nube salvo que se definan esos recursos alternativos. **Decisión del Frente 3:** aceptar esa limitación o añadir reglas sin el requisito.
   - Nota: si se especifica un `<include>`, **solo** se respalda lo incluido (F-16).
3. No marcar `Documents/SQLite` como excluido en iOS. **Sí** marcar con `isExcludedFromBackup` la carpeta de copias previas a migraciones (decisión de Arquitectura), y volver a hacerlo cada vez que se cree, porque algunas operaciones de archivo restablecen ese valor (F-18). Apple lo trata como una guía, no como una garantía (F-18).
4. Umbral de aviso de ~20 MB (ver arriba) visible en la pantalla de datos y privacidad (DAT-03).
5. Migraciones robustas ante una base restaurada con un `user_version` antiguo (D-16).
6. No guardar en la base nada que deba quedarse en el dispositivo (p. ej. un futuro token). Si llega a existir, irá en `no_backup` (Android) o con `isExcludedFromBackup` (iOS).
7. Probar en cada versión mayor con los scripts de F-17 (§4.4). Comprobar que las copias previas a migraciones **no** aparecen en el respaldo restaurado.
8. Comunicar en la app (DAT-03, [PRODUCT](PRODUCT.md)) con el texto TX-11. Con cuenta, cambiar de teléfono = iniciar sesión (D-21). Sin cuenta, los datos solo están en ese teléfono y el respaldo del SO es una red adicional no garantizada.

---

## 7. Clasificación, categoría y público

### 7.1 Categoría

- **Apple:** la categoría **Finance** cubre "apps que realizan transacciones financieras o ayudan con asuntos financieros personales o de negocio". Ejemplos: *personal financial management*, *budgets* ([F-55](https://developer.apple.com/app-store/categories/), consultado 2026-12-10). Elegir una categoría inapropiada va contra las guidelines.
- **Google Play:** existe la categoría **Finance** (ejemplos: banca, pagos, seguros, impuestos, calculadoras de propinas). Se admiten hasta **5 etiquetas** (tags), incluidas etiquetas de accesibilidad como *screen reader-friendly* ([F-56](https://support.google.com/googleplay/android-developer/answer/9859673), consultado 2026-12-10).
- **Recomendación:** categoría principal Finanzas en ambas tiendas.

### 7.2 Declaraciones financieras (Play)

- **Declaración de funciones financieras** ([F-10](https://support.google.com/googleplay/android-developer/answer/13849271), consultado 2026-12-10):
  - **Obligatoria para todos** los desarrolladores con apps publicadas, incluidas las pistas cerrada y abierta.
  - Categorías: banca y préstamos; pagos y transferencias; acuerdos de compra; trading y fondos; servicios de apoyo ("Credit monitoring", "Financial advice", "Insurance", "Other").
  - Opción **"My app doesn't provide any financial features"**.
  - F-10 **no** menciona presupuestos ni registro de gastos. La respuesta prevista para el MVP es "My app doesn't provide any financial features", porque no presta ninguna de las funciones listadas. Riesgo: que se espere "Other". **Pendiente de verificar** con soporte de Play antes de enviar; dejar registrada la justificación.
- **Política de servicios financieros** ([F-11](https://support.google.com/googleplay/android-developer/answer/9876821), consultado 2026-12-10):
  - Define productos y servicios financieros como los "relacionados con la gestión o inversión de dinero y criptomonedas, incluido el asesoramiento personalizado".
  - Las reglas de **préstamos personales** no aplican: sin préstamos, sin TAE, sin acceso a contactos, fotos ni ubicación.
  - No se verificó que un registro manual de gastos quede fuera de "gestión de dinero" (**pendiente de verificar**). Mitigación: la ficha y la app dicen de forma explícita que no se mueve dinero, no se dan créditos ni asesoría y no se conecta a bancos.

### 7.3 Reglas de Apple relevantes para finanzas

Fuente: [F-09](https://developer.apple.com/app-store/review/guidelines/), consultado 2026-12-10.

- **3.2.1(viii)** (trading, inversión o "money management" las envía la institución) y **5.1.1(ix)** (campos regulados, entidad legal): riesgo de interpretación con una cuenta individual (§2.3). **Mitigación:**
  - Notas para App Review: "registro manual, sin conexión, sin cuenta, sin transacciones, sin asesoría".
  - Si la app se rechaza, responder con esa explicación y, si procede, apelar (§10.3).
- **3.2.2(ix)** (préstamos personales): no aplica.
- **3.1.5** (cripto): no aplica.
- **2.1(a):** no hay login, así que no hace falta cuenta de demostración. La app debe estar completa, sin textos provisionales y con URLs funcionales.

### 7.4 Clasificación por edades

- **Play (IARC):**
  - El cuestionario es obligatorio para apps nuevas y existentes. Hay que **rehacerlo** si cambian contenidos o funciones que afecten a las respuestas ([F-48](https://support.google.com/googleplay/android-developer/answer/9859655), consultado 2026-12-10).
  - El resultado lo asignan las autoridades de clasificación. Se espera la clasificación más baja (sin violencia, sin contenido generado por usuarios compartido, sin chat, sin apuestas), pero **el valor final no se conoce hasta completar el cuestionario**.
- **Apple:**
  - Sistema nuevo con valores **4+, 9+, 13+, 16+ y 18+**, visible en dispositivos con iOS 26 o posterior. Hubo que responder las preguntas nuevas **antes del 2026-01-31** para no bloquear actualizaciones. Una app sin clasificar no se publica ([F-46](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions), [F-08](https://developer.apple.com/news/upcoming-requirements/), [F-47](https://developer.apple.com/help/app-store-connect/manage-app-information/set-an-app-age-rating); consultado 2026-12-10).
  - Con las respuestas previstas (sin acceso web libre, sin contenido generado por usuarios, sin mensajería, sin publicidad, sin temas médicos) se espera **4+** (estimación según F-46).
  - Abrir la política de privacidad en el **navegador del sistema** (no en un navegador embebido sin restricciones) evita la capacidad "Unrestricted Web Access" (16+).

### 7.5 Público objetivo y Families

- **Play** ([F-49](https://support.google.com/googleplay/android-developer/answer/9867159), consultado 2026-12-10):
  - Hay que declarar los grupos de edad (5 o menos, 6–8, 9–12, 13–15, 16–17, 18 o más).
  - Si se incluyen menores de 13, aplica la **política de Families**.
  - **Recomendación:** "18 y más" (opcionalmente 16–17; es una decisión de producto). La app **no está dirigida a niños**.
  - Evitar elementos de ficha que "atraigan a niños" (animación infantil o personajes jóvenes). Esto es relevante para el estilo gráfico de la marca "Girl", porque si Play lo interpreta como dirigido a menores puede rechazar la ficha.
  - Requisito previo de la sección: haber declarado anuncios, acceso a la app y política de privacidad.
- **Apple:** no se marca "Made for Kids" (solo es posible con 4+ o 9+ y no corresponde, [F-47](https://developer.apple.com/help/app-store-connect/manage-app-information/set-an-app-age-rating)).

---

## 8. Fichas de tienda

### 8.1 Campos y límites

| Campo | Google Play | App Store | Fuente (consultado 2026-12-10) |
|---|---|---|---|
| Nombre | **30** caracteres | **2–30** caracteres | [F-41](https://support.google.com/googleplay/android-developer/answer/9859152), [F-43](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information), [F-09](https://developer.apple.com/app-store/review/guidelines/) 2.3.7 |
| Descripción corta / subtítulo | Descripción corta: **80** | Subtítulo: **30** | [F-41](https://support.google.com/googleplay/android-developer/answer/9859152), [F-43](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information) |
| Descripción completa | **4.000** | **4.000**, texto plano sin HTML | [F-41](https://support.google.com/googleplay/android-developer/answer/9859152), [F-42](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |
| Palabras clave | No existe el campo | **100 bytes** (no caracteres; cada palabra de más de 2 caracteres) | [F-42](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |
| Texto promocional | — | **170** caracteres | [F-42](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |
| Novedades de la versión | — (notas de versión en el release) | **4.000** | [F-42](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |
| Icono | **512×512 px**, PNG de 32 bits con alfa, ≤1.024 KB | Se incluye en el build (no verificado en este documento) | [F-40](https://support.google.com/googleplay/android-developer/answer/9866151) |
| Gráfico de funciones | **1.024×500 px**, JPEG o PNG de 24 bits sin alfa | — | [F-40](https://support.google.com/googleplay/android-developer/answer/9866151) |
| Capturas de teléfono | **2–8**, JPEG o PNG de 24 bits sin alfa, lados entre 320 y 3.840 px, proporción máxima 2,3:1, 9:16 o 16:9, ≤8 MB cada una | **1–10** por tamaño. Obligatorio el iPhone con Dynamic Island de **pantalla media**: 1.179×2.556 o 1.206×2.622 (vertical). JPEG o PNG **sin alfa** | [F-40](https://support.google.com/googleplay/android-developer/answer/9866151), [F-44](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications) |
| Capturas de tablet | Tablets y Chromebooks: mínimo **4**, entre 1.080 y 7.680 px, 16:9 o 9:16 (si se publican) | **Si la app soporta iPadOS:** iPad de **13"**, 2.064×2.752 o 2.048×2.732 (vertical) | [F-40](https://support.google.com/googleplay/android-developer/answer/9866151), [F-44](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications) |
| URL de soporte | Correo de contacto **obligatorio**; web recomendada; teléfono opcional | URL de soporte **obligatoria**, que lleve a información de contacto real | [F-41](https://support.google.com/googleplay/android-developer/answer/9859152), [F-42](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |
| URL de privacidad | Obligatoria | Obligatoria | [F-52](https://support.google.com/googleplay/android-developer/answer/10144311), [F-43](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information) |

**Notas:**
- Apple escala automáticamente las capturas a tamaños menores si la interfaz es coherente ([F-44](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)).
- **Decisión de Producto o Arquitectura:** si el MVP declara soporte de iPad (Expo `ios.supportsTablet`), hacen falta capturas de 13" y pruebas en iPad. Se recomienda fijarlo de forma explícita; el valor por defecto de Expo queda **pendiente de verificar**.
- F-44 anuncia capturas obligatorias de "iPhone Duo" desde abril de 2027 para apps con el SDK de iOS 27.1 o posterior. No afecta a M1, pero hay que vigilarlo.

### 8.2 Borradores en español

**Regla de contenido:** nada que el MVP no haga. Sin "sincroniza con tu banco", sin "IA" ni "asesoría". Tampoco precios en los metadatos (2.3.7, [F-09](https://developer.apple.com/app-store/review/guidelines/)).

| Campo | Borrador | Longitud |
|---|---|---|
| Nombre, opción A | `Finance Girl` | 12 caracteres |
| Nombre, opción B | `Finance Girl: gastos y cuentas` | 30 caracteres (al límite) |
| Subtítulo iOS, opción A | `Tus finanzas, en tu teléfono` | 28 caracteres |
| Subtítulo iOS, opción B | `Gastos, ingresos y gráficas` | 27 caracteres |
| Descripción corta Play, opción A | `Registra gastos e ingresos y entiende tu dinero con gráficas. Sin crear cuenta.` | 79 caracteres |
| Descripción corta Play, opción B | `Tus cuentas, gastos e ingresos en gráficas claras. Funciona sin internet.` | 73 caracteres |
| Palabras clave iOS | `presupuesto,gastos,ingresos,dinero,ahorro,cuentas,tarjeta,efectivo,control,registro,comercios` | 93 bytes (≤100) |
| Texto promocional iOS | `Registra tus movimientos en segundos y toca cualquier cifra del panel para ver exactamente qué movimientos la forman.` | 117 caracteres |

**Descripción completa** (para Play y App Store; 1.812 caracteres, por debajo de 4.000):

```text
Finance Girl te ayuda a llevar el control de tu dinero de forma simple y privada. Registras tus movimientos a mano y la app te muestra en qué se va tu dinero, sin crear cuenta y sin conectarse a tu banco.

QUÉ PUEDES HACER
• Crear cuentas de efectivo, banco y tarjeta de crédito, cada una con su moneda y saldo inicial.
• Registrar gastos, ingresos, transferencias entre tus cuentas (incluido el pago de la tarjeta) y reembolsos.
• Organizar tus gastos por categorías y comercios, con autocompletado.
• Ver el saldo de cada cuenta y el total por moneda.
• Consultar el resumen del mes: ingresos, gastos netos y flujo neto.
• Explorar gráficas de evolución mensual, por categoría y por comercio.
• Tocar cualquier cifra del panel para ver la lista exacta de movimientos que la forman.
• Buscar y filtrar tu historial por período, cuenta, categoría, comercio, tipo o texto.
• Exportar tus movimientos y cuentas a un archivo CSV y compartirlo con la app que elijas.

TUS DATOS SE QUEDAN EN TU TELÉFONO
• No necesitas crear una cuenta.
• Tus datos se guardan solo en tu dispositivo y la app funciona sin conexión.
• No vendemos ni compartimos tus datos, y la app no incluye herramientas de analítica de terceros.
• Puedes borrar todos tus datos desde la app cuando quieras.

VARIAS MONEDAS
Cada cuenta tiene su propia moneda y los totales se muestran por separado para cada una. La app no convierte entre monedas.

LO QUE FINANCE GIRL NO HACE (POR AHORA)
• No se conecta a tu banco ni descarga movimientos automáticamente.
• Si creas una cuenta, tus datos se respaldan y aparecen al iniciar sesión en otro teléfono, sea Android o iPhone. Sin cuenta, solo están en tu teléfono.
• No mueve dinero, no ofrece créditos ni da asesoría financiera.

¿Dudas o sugerencias? Escríbenos a [correo de soporte].
```

- **Accesibilidad:** solo después de verificarla en la fase B (§4.4) se puede añadir un párrafo del tipo "Compatible con TalkBack y VoiceOver y con texto grande". Ver §9.
- **Capturas sugeridas (6, ambas tiendas):**
  1. Panel del mes con ingresos, gastos netos y flujo neto.
  2. Gráfica por categoría.
  3. Ranking de comercios.
  4. Registrar un gasto.
  5. Historial filtrado.
  6. Pantalla de privacidad ("Tus datos se quedan en tu teléfono").
- **Datos de las capturas:** ficticios, con la moneda decidida en DA-02 (mientras tanto, "XXX" según [C-06](DECISIONS.md)).

### 8.3 Riesgo de nombre y marca (decisión abierta DA-07)

- Apple prohíbe usar marcas o nombres de terceros sin permiso (4.1(c), 5.2.1) y las apps que suplantan a otras (4.1(b)) ([F-09](https://developer.apple.com/app-store/review/guidelines/)). Play tiene políticas equivalentes de suplantación y propiedad intelectual. No se consultaron en este documento: **pendiente de verificar** la URL exacta.
- "Finance Girl" combina dos palabras comunes. Puede haber marcas registradas o apps con nombres parecidos.
- **Recomendaciones:**
  - (a) Búsqueda en las oficinas de marcas del país de lanzamiento y en bases internacionales, como la Global Brand Database de la OMPI (branddb.wipo.int), la oficina de EE. UU. y la EUIPO si se distribuye allí.
  - (b) Búsqueda en ambas tiendas de nombres similares.
  - (c) Valorar consulta legal y registro propio antes de invertir en marca.
  - (d) Tener un nombre alternativo preparado.

---

## 9. Accesibilidad declarable

### 9.1 Accessibility Nutrition Labels de Apple

Fuente: [F-45](https://developer.apple.com/help/app-store-connect/manage-app-accessibility/overview-of-accessibility-nutrition-labels), consultado 2026-12-10.

- **Estado:** **vigentes y voluntarias por ahora**. Apple anuncia que "con el tiempo" serán obligatorias para enviar apps nuevas y actualizaciones, sin fecha publicada (**pendiente de verificar** en F-08 periódicamente).
- **Dónde se ven:** en dispositivos con iOS 26 o posterior. Si no se declara nada, la sección aparece igualmente indicando que no se ha declarado soporte.
- **Funciones declarables:** VoiceOver, Voice Control, Larger Text (aumento del **200 % o más**), Dark Interface, Differentiate Without Color Alone, Sufficient Contrast, Reduced Motion, Captions y Audio Descriptions.
- **Regla clave:** solo se declara una función si la usuaria puede completar **todas las tareas comunes** con ella. Las tareas comunes son la funcionalidad principal más la primera ejecución, el login, las compras y los ajustes.
- **Revisión:** App Review puede pedir que se corrijan etiquetas engañosas.
- **URL opcional:** se puede añadir una URL de accesibilidad.

### 9.2 Relación con D-20

| Etiqueta de Apple | Cobertura en D-20 | Comentario |
|---|---|---|
| VoiceOver | Sí (lectores de pantalla) | Incluye las alternativas en tabla o lista de cada gráfica |
| Voice Control | Implícita (etiquetas accesibles) | Requiere nombres visibles coherentes con las etiquetas accesibles. Probar |
| Larger Text | Parcial ("tamaños de texto dinámicos") | Apple exige **200 % o más**. Ver Discrepancias |
| Sufficient Contrast | Sí (contraste AA) | — |
| Differentiate Without Color Alone | Sí ("ninguna información solo por color") | Clave en las gráficas (categorías, positivo y negativo) |
| Reduced Motion | No mencionada | Animaciones de las gráficas. Ver Discrepancias |
| Dark Interface | No mencionada | Decisión de Producto. Ver Discrepancias |
| Captions / Audio Descriptions | No aplica (sin vídeo ni audio) | No se declaran |

- **Tareas comunes propuestas para la evaluación:** onboarding (DAT-04), crear una cuenta (CTA-01), registrar un gasto, un ingreso y una transferencia (MOV-01…03), ver el panel y profundizar (PAN-01, PAN-05), filtrar el historial (BUS-02), exportar CSV (DAT-02), ajustes y privacidad (DAT-03).
- **Plan:** auditar durante la fase B (§4.4) y declarar en App Store Connect **solo** las funciones que pasen los criterios de Apple. Mantener un registro de la evaluación con fecha y versión.
- **Play:** permite etiquetas de accesibilidad como *screen reader-friendly* ([F-56](https://support.google.com/googleplay/android-developer/answer/9859673)). Se aplican con el mismo criterio de evidencia.

---

## 10. Proceso de lanzamiento y operación

### 10.1 Primer lanzamiento

- **Play:**
  - Las publicaciones por fases (*staged rollout*) **solo sirven para actualizaciones**, no para la primera publicación ([F-38](https://support.google.com/googleplay/android-developer/answer/6346149), consultado 2026-12-10).
  - Para controlar el momento de salida se puede usar **publicación gestionada** (*managed publishing*): una vez aprobados los cambios, se decide cuándo publicarlos.
  - La revisión puede tardar "hasta siete días o más en casos excepcionales" para ciertas cuentas ([F-58](https://support.google.com/googleplay/android-developer/answer/9859751), consultado 2026-12-10).
- **Apple:**
  - App Review "revisa al menos el 50 % de los envíos en menos de 24 horas y el 90 % en menos de 48 horas" ([F-57](https://developer.apple.com/distribute/app-review/), consultado 2026-12-10).
  - El lanzamiento por fases se ofrece "al enviar una actualización de versión" ([F-39](https://developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases)). Si aplica a la primera versión queda **pendiente de verificar**; se asume que no.

### 10.2 Actualizaciones por fases

| | Google Play ([F-38](https://support.google.com/googleplay/android-developer/answer/6346149)) | App Store ([F-39](https://developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases)) |
|---|---|---|
| Mecanismo | Se elige el porcentaje de usuarios, que **no sube automáticamente**. Selección aleatoria y sin aviso | **7 días**: 1 %, 2 %, 5 %, 10 %, 20 %, 50 %, 100 %. Solo para usuarios con actualizaciones automáticas. Cualquiera puede actualizar manualmente |
| Detener | "Halt": nadie más la recibe. Quien ya la tiene la conserva | Pausa de hasta **30 días en total**, sin límite de pausas. "Release to All Users" en cualquier momento |
| EAS | `releaseStatus: "inProgress"` con `rollout` entre 0 y 1 ([F-36](https://docs.expo.dev/eas/json/)) | Se configura en App Store Connect |

**Política propuesta (estimación):** en Play, 10 % → 50 % → 100 % en unos 7 días, vigilando los fallos en la consola. En Apple, phased release activado en todas las actualizaciones no urgentes.

### 10.3 Revisión y rechazos

- **Apple:** comunicación con App Review en la sección *App Review* de App Store Connect. Se puede apelar ante el **App Review Board**, con una apelación por envío rechazado, dando motivos concretos de cumplimiento. Para errores críticos hay revisión **acelerada** ([F-57](https://developer.apple.com/distribute/app-review/)).
- **Play:** el proceso de apelación por políticas no se consultó en este documento (**pendiente de verificar**: Policy status en Play Console).
- **Procedimiento interno ante un rechazo:**
  1. Registrar el motivo literal y la guideline o política citada.
  2. Clasificar: metadatos (corregir la ficha), binario (nuevo build) o malentendido (responder o apelar con evidencia: vídeo, notas de revisión).
  3. Para los riesgos previstos de §7.3, tener redactada de antemano la explicación "registro manual, sin servicios financieros".
  4. Actualizar este documento si el rechazo revela un requisito no documentado.

### 10.4 Versionado y cadencia

- `version` (SemVer `MAJOR.MINOR.PATCH`) corresponde a `CFBundleShortVersionString` en iOS y a `versionName` en Android ([F-26](https://docs.expo.dev/versions/latest/config/app/)).
- `android.versionCode` es un entero positivo que se incrementa en cada release. `ios.buildNumber` corresponde a `CFBundleVersion`.
- **Recomendación:** `cli.appVersionSource: "remote"` y `autoIncrement: true` en el perfil de producción ([F-36](https://docs.expo.dev/eas/json/)), para no repetir números de build.
- **Cadencia propuesta (estimación):**
  - Correcciones urgentes (*hotfix*) cuando haga falta.
  - Versiones menores cada 2–4 semanas durante M2–M3.
  - **Revisión anual obligatoria de requisitos:** el nivel de API de Play ([F-01](https://support.google.com/googleplay/android-developer/answer/11926878); la fecha de 2026 fue el 31 de agosto) y la versión de Xcode y el SDK de Apple ([F-08](https://developer.apple.com/news/upcoming-requirements/); la de 2026 fue el 28 de abril).
  - Antes del **2027-02-01**, verificar el soporte de 16 KB en cada actualización ([F-54](https://developer.android.com/guide/practices/page-sizes)).
- **Por cada versión:** volver a revisar Data safety y App Privacy, la clasificación (si cambia el contenido), el privacy manifest y las capturas si cambia la interfaz.

### 10.5 Qué cambia en M2–M4

| Hito | Cambio de producto | Impacto en tiendas y privacidad |
|---|---|---|
| M2 Presupuestos y metas | Solo local | Sin cambios en privacidad. Actualizar la ficha y las capturas. Si se añaden **notificaciones locales**, en Android 13 o superior hace falta el permiso `POST_NOTIFICATIONS` y en iOS una solicitud de autorización. Actualizar §5 y la política (**pendiente de verificar** los detalles cuando se diseñe) |
| M3 Recurrencias, importación y respaldo completo | Importar CSV o archivos de respaldo con el selector de documentos del sistema | Sigue siendo local. Si se leen metadatos de archivos elegidos por la usuaria en iOS, podría aplicar el motivo de *file timestamp* para archivos con acceso concedido por la usuaria ([F-23](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitypereasons)). La importación de extractos bancarios **no** convierte la app en un servicio bancario, pero la ficha debe decir que es una importación manual de archivos |
| M4 Sincronización (Supabase) con cuenta | Cuenta de usuario y datos financieros en un servidor | **Eliminación de cuenta obligatoria** en ambas tiendas: en la app y mediante **enlace web** en Play ([F-53](https://support.google.com/googleplay/android-developer/answer/13327111)); en la app en Apple (5.1.1(v), [F-09](https://developer.apple.com/app-store/review/guidelines/)). **Data safety:** se recopila "Financial info, Other financial info" y "Personal info, Email" (u otro identificador), para la funcionalidad de la app, cifrado en tránsito y con eliminación disponible. Supabase como proveedor de servicios ([F-12](https://support.google.com/googleplay/android-developer/answer/10787469)). **Apple:** Financial Info, Other Financial Info y Contact Info, Email Address, vinculados a la identidad ([F-13](https://developer.apple.com/app-store/app-privacy-details/)). Desaparece "Data Not Collected". **Nueva política de privacidad**: encargado del tratamiento, ubicación de los servidores, retención y transferencias internacionales. Si hay login, App Review necesita una cuenta de demostración (2.1(a)). Revisar las reglas de respaldo: excluir tokens y la caché de sincronización |
| M4 Integración bancaria | Lectura de cuentas bancarias mediante un agregador | **Probable cuenta de organización obligatoria** en Play ("productos y servicios financieros", [F-05](https://support.google.com/googleplay/android-developer/answer/13634885)) y **entidad legal** en Apple (5.1.1(ix), 3.2.1(viii), [F-09](https://developer.apple.com/app-store/review/guidelines/)). Actualizar la **declaración de funciones financieras** ([F-10](https://support.google.com/googleplay/android-developer/answer/13849271)). Poder demostrar licencias o documentación del proveedor regulado ([F-11](https://support.google.com/googleplay/android-developer/answer/9876821)). **Consentimiento explícito** con divulgación destacada antes de pedir acceso ([F-52](https://support.google.com/googleplay/android-developer/answer/10144311)). Proveedor regulado (*open banking*) según el **país**. Nunca guardar credenciales bancarias en la app. Todo sujeto a DA-01 |

---

## 11. Decisiones abiertas y riesgos

### 11.1 Decisiones abiertas

| ID | Decisión | Opciones | Recomendación del Frente 4 | Afecta a |
|---|---|---|---|---|
| DA-01 | País(es) de lanzamiento | — | Empezar por 1 país. Determina la ley de privacidad, el trader status de la UE (DSA) y la viabilidad bancaria de M4 | §6.5, C-06, §10.5 |
| DA-02 | Moneda principal (por defecto en el onboarding y en las capturas) | ISO 4217 del país de lanzamiento | Alinear con DA-01. Coordinar con D-01 y D-15 | §8.2, DAT-04 |
| DA-03 | Idiomas de la ficha | es (variante neutra) / es + en / variantes regionales | Español neutro para M1. Añadir inglés si el país lo justifica | §8 |
| DA-04 | Tipo de cuenta de desarrollador y nombre del vendedor | Personal o individual / organización | Organización si existe o existirá una entidad (por M4 y por la privacidad de la titular). Si no, personal con aceptación explícita de la exposición del nombre legal y del calendario de prueba cerrada | §2 |
| DA-05 | Dominio y hosting de la política de privacidad y la página de soporte | Dominio propio / páginas estáticas gratuitas | **Dominio propio**: obligatorio para organización en Apple ([F-07](https://developer.apple.com/programs/enroll/)) y más estable para la URL de la política | C-07, C-08 |
| DA-06 | Correo de soporte y privacidad | Alias del dominio propio | `soporte@<dominio>` y `privacidad@<dominio>` (o uno solo) | §6.5, §8 |
| DA-07 | Nombre definitivo y marca | "Finance Girl" / alternativa | Búsqueda de marca antes de M1 | §8.3 |
| DA-08 | Soporte de iPad y tablets en M1 | Solo teléfono / también tablet | Solo teléfono en M1 (menos capturas y pruebas), salvo decisión de Producto | §8.1 |
| DA-09 | SDK de errores (Sentry u otro) | Ninguno (D-16) / opt-in | **Resuelta:** ninguno en el MVP. Log local exportable a mano más informes de fallos de las tiendas. Sentry solo opt-in y con decisión del coordinador después del MVP | §6.3 |
| DA-10 | SQLCipher (cifrado de la base) | Sí / No | **Resuelta por Arquitectura:** no en el MVP (rompería la restauración del respaldo del SO). Se confía en iOS Data Protection y en FBE de Android | §3.2.2 |

### 11.2 Riesgos

| ID | Riesgo | Probabilidad / impacto | Mitigación |
|---|---|---|---|
| R-01 | Retraso de M1 por la prueba cerrada (12 testers, 14 días consecutivos) y la revisión de producción de Play | Alta / alto (con cuenta personal) | Crear la cuenta y reclutar 20 testers en M0. Plan de §4.4 |
| R-02 | Interpretación de "finanzas" como servicio regulado (Apple 3.2.1(viii) y 5.1.1(ix); Play, cuenta de organización) | Media / alto | Ficha y notas de revisión explícitas. Cuenta de organización si es viable (DA-04) |
| R-03 | Un SDK o librería envía datos sin que lo sepamos y la declaración "no recopila" pasa a ser falsa | Media / alto | Auditoría de red en cada versión (C-18). Revisar los `PrivacyInfo` y la documentación de cada dependencia, incluida la de gráficas (spike de M0) |
| R-04 | Pérdida de datos al cambiar de dispositivo (no hay sincronización) | Alta / alto para la usuaria | CSV en M1, aviso claro en la app, respaldo del SO configurado y probado. Respaldo completo en M3 |
| R-05 | Datos financieros en respaldos de nube sin cifrar (Android sin bloqueo de pantalla) | Baja–media / medio | `disableIfNoEncryptionCapabilities="true"` y `requireFlags="clientSideEncryption"` (§6.7) |
| R-06 | Rechazo de Apple por el privacy manifest (motivos que faltan en dependencias estáticas) | Media / medio | Subida temprana a TestFlight en la fase A. Declarar motivos en `app.json` |
| R-07 | Conflicto de marca con "Finance Girl" | Desconocida / alto | Búsqueda de marca (DA-07) |
| R-08 | Estética de marca interpretada como dirigida a menores (Families) | Baja / medio | Ficha sin estética infantil. Público 18 o más |
| R-09 | Requisitos que cambian (nivel de API anual, Xcode, 16 KB desde el 2027-02-01, etiquetas de accesibilidad obligatorias) | Alta / medio | Revisión trimestral de F-01, F-08, F-45 y F-54 |
| R-10 | Pérdida del keystore de subida o de credenciales de iOS | Baja / medio | Las gestiona EAS, con respaldo seguro fuera del repositorio. Existe reset de clave de subida en Play ([F-50](https://support.google.com/googleplay/android-developer/answer/9842756)) |

---

## 12. Apéndice: fuentes

Todas consultadas el **2026-12-10**. "Parcial" = la página no se pudo leer completa con las herramientas disponibles; los puntos que dependen de ella están marcados en el texto.

| ID | Fuente | URL | Estado |
|---|---|---|---|
| F-01 | Play Console Help — Target API level requirements | https://support.google.com/googleplay/android-developer/answer/11926878 | Leída |
| F-02 | Android Developers — Meet Google Play's target API level requirement | https://developer.android.com/google/play/requirements/target-sdk | Leída |
| F-03 | Play Console Help — App testing requirements for new personal developer accounts | https://support.google.com/googleplay/android-developer/answer/14151465 | Leída |
| F-04 | Play Console Help — Get started with Play Console (registro, tarifa) | https://support.google.com/googleplay/android-developer/answer/6112435 | Leída |
| F-05 | Play Console Help — Choose a developer account type | https://support.google.com/googleplay/android-developer/answer/13634885 | Leída |
| F-06 | Play Console Help — Required information and verifications | https://support.google.com/googleplay/android-developer/answer/13628312 | Leída |
| F-07 | Apple — Apple Developer Program enrollment | https://developer.apple.com/programs/enroll/ | Leída |
| F-08 | Apple — Upcoming requirements | https://developer.apple.com/news/upcoming-requirements/ | Leída |
| F-09 | Apple — App Review Guidelines | https://developer.apple.com/app-store/review/guidelines/ | Parcial (leída hasta 5.2.5; el resto de la sección 5 no se leyó) |
| F-10 | Play Console Help — Financial features declaration | https://support.google.com/googleplay/android-developer/answer/13849271 | Leída |
| F-11 | Play Policy — Financial Services | https://support.google.com/googleplay/android-developer/answer/9876821 | Parcial (texto truncado al final) |
| F-12 | Play Console Help — Data safety section | https://support.google.com/googleplay/android-developer/answer/10787469 | Leída |
| F-13 | Apple — App privacy details on the App Store | https://developer.apple.com/app-store/app-privacy-details/ | Leída |
| F-14 | App Store Connect Help — Manage app privacy | https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy | Leída |
| F-15 | Apple — Privacy labels ("Data Not Collected") | https://www.apple.com/privacy/labels/ | Vía buscador |
| F-16 | Android Developers — Back up user data with Auto Backup | https://developer.android.com/identity/data/autobackup | Leída |
| F-17 | Android Developers — Test backup and restore | https://developer.android.com/identity/data/testingbackup | Leída |
| F-18 | Apple Documentation — Optimizing your app's data for iCloud backup | https://developer.apple.com/documentation/foundation/optimizing-your-app-s-data-for-icloud-backup | Leída (JSON de la documentación) |
| F-19 | Apple Support — What does iCloud back up? | https://support.apple.com/en-us/108770 | Leída |
| F-20 | Apple Support — Back up iPhone | https://support.apple.com/guide/iphone/back-up-iphone-iph3ecf67d29/ios | Parcial (vía buscador) |
| F-21 | Expo — Privacy manifests | https://docs.expo.dev/guides/apple-privacy/ | Leída |
| F-22 | Apple Documentation — Describing use of required reason API | https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api | Leída (JSON) |
| F-23 | Apple Documentation — NSPrivacyAccessedAPITypeReasons | https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitypereasons | Leída (JSON) |
| F-24 | Apple Documentation — Complying with encryption export regulations | https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations | Leída (JSON) |
| F-25 | Apple Documentation — ITSAppUsesNonExemptEncryption | https://developer.apple.com/documentation/bundleresources/information-property-list/itsappusesnonexemptencryption | Leída (JSON) |
| F-26 | Expo — App config (app.json) reference | https://docs.expo.dev/versions/latest/config/app/ | Leída |
| F-27 | Expo — Permissions guide | https://docs.expo.dev/guides/permissions/ | Leída |
| F-28 | Expo — SQLite (SDK 58) | https://docs.expo.dev/versions/latest/sdk/sqlite/ | Leída |
| F-29 | Expo — Sharing | https://docs.expo.dev/versions/latest/sdk/sharing/ | Leída |
| F-30 | Expo — SDK versions (tabla de compatibilidad) | https://docs.expo.dev/versions/latest/ | Leída |
| F-31 | Play Console Help — Set up an open, closed, or internal test | https://support.google.com/googleplay/android-developer/answer/9845334 | Leída |
| F-32 | App Store Connect Help — TestFlight overview | https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview | Leída |
| F-33 | Apple — TestFlight | https://developer.apple.com/testflight/ | Leída |
| F-34 | Expo — Submit to Google Play Store | https://docs.expo.dev/submit/android/ | Leída |
| F-35 | Expo — Submit to Apple App Store | https://docs.expo.dev/submit/ios/ | Leída |
| F-36 | Expo — eas.json reference | https://docs.expo.dev/eas/json/ | Leída |
| F-37 | Expo — App credentials | https://docs.expo.dev/app-signing/app-credentials/ | Leída |
| F-38 | Play Console Help — Release app updates with staged rollouts | https://support.google.com/googleplay/android-developer/answer/6346149 | Leída |
| F-39 | App Store Connect Help — Release a version update in phases | https://developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases | Leída |
| F-40 | Play Console Help — Add preview assets (icono, gráfico, capturas) | https://support.google.com/googleplay/android-developer/answer/9866151 | Leída |
| F-41 | Play Console Help — Create and set up your app (límites de texto, contacto) | https://support.google.com/googleplay/android-developer/answer/9859152 | Leída |
| F-42 | App Store Connect Help — Platform version information | https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information | Leída |
| F-43 | App Store Connect Help — App information | https://developer.apple.com/help/app-store-connect/reference/app-information/app-information | Leída |
| F-44 | App Store Connect Help — Screenshot specifications | https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications | Leída (HTML) |
| F-45 | App Store Connect Help — Overview of Accessibility Nutrition Labels | https://developer.apple.com/help/app-store-connect/manage-app-accessibility/overview-of-accessibility-nutrition-labels | Leída (HTML) |
| F-46 | App Store Connect Help — Age ratings values and definitions | https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions | Leída (HTML) |
| F-47 | App Store Connect Help — Set an app age rating | https://developer.apple.com/help/app-store-connect/manage-app-information/set-an-app-age-rating | Parcial |
| F-48 | Play Console Help — Content ratings | https://support.google.com/googleplay/android-developer/answer/9859655 | Leída |
| F-49 | Play Console Help — Target audience and app content | https://support.google.com/googleplay/android-developer/answer/9867159 | Leída |
| F-50 | Play Console Help — Use Play App Signing | https://support.google.com/googleplay/android-developer/answer/9842756 | Leída |
| F-51 | Android Developers — About Android App Bundles | https://developer.android.com/guide/app-bundle | Leída |
| F-52 | Play Policy — User Data (política de privacidad) | https://support.google.com/googleplay/android-developer/answer/10144311 | Leída |
| F-53 | Play Console Help — Account deletion requirements | https://support.google.com/googleplay/android-developer/answer/13327111 | Leída |
| F-54 | Android Developers — Support 16 KB page sizes | https://developer.android.com/guide/practices/page-sizes | Leída |
| F-55 | Apple — App Store categories | https://developer.apple.com/app-store/categories/ | Leída |
| F-56 | Play Console Help — Choose a category and tags | https://support.google.com/googleplay/android-developer/answer/9859673 | Leída |
| F-57 | Apple — App Review | https://developer.apple.com/distribute/app-review/ | Leída |
| F-58 | Play Console Help — Publishing status / review times | https://support.google.com/googleplay/android-developer/answer/9859751 | Leída |
| <a id="f-59"></a>F-59 | Código fuente oficial de Expo publicado en npm, inspeccionado localmente: `expo-sqlite@58.0.18` (`ios/SQLiteModule.swift`; Android: `SQLiteModule.kt`, rama `main` de github.com/expo/expo), `expo-template-bare-minimum@58.0.38` (`android/app/src/main/AndroidManifest.xml`), `@expo/config-plugins@58.0.14` (`build/android/AllowBackup.js`), `@expo/prebuild-config@58.0.21` (`withDefaultPlugins.js`) | https://www.npmjs.com/package/expo-sqlite · https://www.npmjs.com/package/expo-template-bare-minimum · https://www.npmjs.com/package/@expo/config-plugins | Leída (código) |

### 12.1 Puntos pendientes de verificar (resumen)

1. Si una app de registro manual de gastos cuenta como "financial products and services" o "money management": cuenta de organización en Play, 3.2.1(viii) en Apple, respuesta en la declaración de funciones financieras (§2.3, §7.2, §7.3).
2. Si la prueba cerrada de F-03 tampoco aplica a cuentas de organización. Si una cuenta personal se puede convertir en organización o cómo transferir la app.
3. Tratamiento explícito del respaldo del SO en Data safety (§6.3).
4. Si algún módulo por defecto de Expo envía datos (auditoría de red). `expo-updates` queda descartado en el MVP. Si los informes de fallos de las tiendas (Android vitals, Xcode Organizer) afectan a las declaraciones de privacidad.
5. Required reason APIs reales del binario con Expo SDK 58 (§3.2.1).
6. Informe anual de autoclasificación de cifrado (§3.2.2). SQLCipher queda descartado en el MVP.
7. Límite de Auto Backup: 25 MB (F-16) frente a "2 MB" (F-17).
8. Cifrado y detalles del respaldo de iOS en ordenador, almacenamiento gratuito de iCloud e Inicio rápido (§6.7).
9. Fecha en que las Accessibility Nutrition Labels serán obligatorias (§9).
10. Si el phased release de Apple aplica a la primera versión (§10.1).
11. Valor por defecto de `ios.supportsTablet` en Expo (§8.1).
12. URLs de las políticas de Play sobre suplantación y propiedad intelectual, y proceso de apelación de Play (§8.3, §10.3).
13. Que `alpha` sea la pista cerrada por defecto al usar `eas submit` (§4.3).

---

## Discrepancias propuestas al coordinador

Ninguna decisión se cambia en este documento. Se proponen ajustes con su motivo:

1. **D-19 (hitos): mover la preparación de cuentas a M0.**
   - **Propuesta:** en M0, crear las cuentas de desarrollador, publicar la política de privacidad y la página de soporte (dominio, DA-05 y DA-06), hacer la búsqueda de marca (DA-07) y empezar a reclutar unos 20 testers.
   - **Motivo:** con una cuenta personal de Play, la publicación exige 14 días consecutivos de prueba cerrada con ≥12 testers, más una revisión de "Apply for production" de hasta unos 7 días ([F-03](https://support.google.com/googleplay/android-developer/answer/14151465)). La inscripción en Apple como organización requiere D-U-N-S y un sitio web ([F-07](https://developer.apple.com/programs/enroll/)). Si todo esto empieza en M1, el calendario de M1 crece unas 5 semanas (estimación, §4.4).
2. **D-16: aclarar lo que "sin servidor" no cubre.**
   - **Propuesta:** dejar explícito que D-16 se refiere a los **datos de la app**.
   - **Motivo:** las tiendas exigen una URL pública de política de privacidad, una URL de soporte y un correo de contacto ([F-52](https://support.google.com/googleplay/android-developer/answer/10144311), [F-42](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information), [F-41](https://support.google.com/googleplay/android-developer/answer/9859152)). Es decir, hace falta un sitio web estático aunque no haya backend.
   - **Confirmación:** se confirma que "sin analítica de terceros" **es compatible** con ambas tiendas. Ninguna la exige.
3. **D-17: precisar el "respaldo del SO" con configuración explícita y cifrado obligatorio.**
   - **Propuesta:** añadir a D-17 que el respaldo del SO se configura así: `allowBackup` explícito, inclusión solo de `files/SQLite` y subida a la nube **solo con cifrado de extremo a extremo** (`disableIfNoEncryptionCapabilities`/`clientSideEncryption`). Y que **no** cubre el cambio Android ↔ iOS.
   - **Motivo:** hoy el resultado depende de valores por defecto de Expo (la plantilla trae `allowBackup="false"` y el plugin lo cambia a `true`, [F-59](#f-59)). Además, los datos financieros sin bloqueo de pantalla podrían respaldarse sin cifrado E2E ([F-16](https://developer.android.com/identity/data/autobackup)).
   - **Coste:** esto excluye de la nube a quien no tenga bloqueo de pantalla. La alternativa es aceptarlo y declararlo en la política.
   - **Compatibilidad:** lo anterior es compatible con lo que ya decidió Arquitectura (exclusión de las copias previas a migraciones, aviso a partir de ~20 MB y sin SQLCipher). Solo se pide que quede escrito en D-17.
4. **D-20 (accesibilidad): fijar umbrales alineados con las Accessibility Nutrition Labels de Apple.**
   - **Propuesta:** (a) "tamaños de texto dinámicos" con soporte **de hasta el 200 %** sin pérdida de contenido ni funcionalidad, que es el umbral de "Larger Text" en [F-45](https://developer.apple.com/help/app-store-connect/manage-app-accessibility/overview-of-accessibility-nutrition-labels); (b) respetar "**Reducir movimiento**" en las animaciones de las gráficas; (c) decidir si el MVP incluye **modo oscuro** ("Dark Interface").
   - **Motivo:** así se podrán declarar más etiquetas cuando pasen a ser obligatorias.
5. **D-18 / spike de gráficas (M0): añadir un criterio de privacidad.**
   - **Propuesta:** la librería elegida no debe hacer llamadas de red ni incluir telemetría. Debe tener `PrivacyInfo.xcprivacy` en iOS (o no usar required reason APIs) y código nativo compatible con 16 KB en Android ([F-54](https://developer.android.com/guide/practices/page-sizes)).
   - **Motivo:** cualquier envío de datos por parte de una dependencia invalida "Data Not Collected" y la respuesta de Data safety ([F-12](https://support.google.com/googleplay/android-developer/answer/10787469), [F-13](https://developer.apple.com/app-store/app-privacy-details/)).

**Resolución del coordinador (2026-12-10):** 1 → C-14 (B-30..B-33 en M0); 2 → C-15; 3 → C-16; 4 → C-17 y DA-09; 5 → C-18. Observabilidad → C-19. Detalle en [DECISIONS.md](DECISIONS.md).
