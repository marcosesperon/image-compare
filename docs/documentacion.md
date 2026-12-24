# Comparador de imágenes — documentación

## 1. Introducción

Herramienta **local** para comparar dos imágenes, equivalente al comparador de
`moreonlinetools`. Todo el procesamiento ocurre **en el navegador**: las imágenes
no se suben a ningún servidor ni salen de tu equipo.

Es una única página hecha con **HTML + JavaScript puro** (sin dependencias ni
compilación). Se abre con doble clic en `index.html`.

El aspecto está inspirado en el **Liquid Glass** de Apple: las imágenes ocupan toda la
ventana, sobre un gris neutro, y los controles son piezas de cristal que flotan encima.
Los grises no tiran a ningún color para no engañar al ojo; el naranja es siempre A y el
azul siempre B.

### Qué hace
- Carga dos imágenes (A y B) por botón o **arrastrar y soltar**.
- Cuatro **modos de comparación**:
  - **Deslizador**: divisor arrastrable (ratón, dedo o flechas del teclado) que
    revela A a un lado y B al otro.
  - **Lado a lado**: las dos imágenes en paralelo.
  - **Superposición**: A encima de B con **opacidad** regulable.
  - **Diferencia**: resalta los píxeles que cambian (lo igual sale negro).
- **Zoom**: botones − y + (de 10 % a 500 %), *Ajustar* (encaja en pantalla) y *100%*.
  Al ampliar o reducir se mantiene el centro de lo que estás mirando.
- **Intercambiar A↔B**.
- Formatos: PNG, JPEG, WebP, GIF y BMP. Máximo **20 MB** por imagen.
- Tema **claro y oscuro** (se recuerda la elección).
- **Botón de donación**: un enlace a Buy Me a Coffee. Es de cristal con un
  tinte amarillo, y se pone amarillo del todo al pasar el cursor. Con alguna imagen cargada
  se queda en un círculo con la taza, sin color. En ventanas estrechas solo sale con la mesa vacía. No carga nada de esa web:
  la dirección está en el enlace `btn_cafe` de `index.html`.

## 2. Cómo se usa

1. Abre `index.html` con doble clic.
2. Suelta la **imagen A** en la mitad izquierda y la **imagen B** en la derecha, o haz
   clic en cada mitad para elegirlas. También puedes soltar **las dos a la vez** en
   cualquier punto de la página: se reparten por nombre, la primera a A y la segunda a B.
3. Elige un **modo** de comparación.
4. Usa el **zoom** y, en superposición, la **opacidad** para analizar.

## 3. Estructura de ficheros

```
image-compare/
├── index.html        La página. Incrusta los iconos que usa (ver nota file://).
├── app.css           Todos los estilos. Los colores están juntos al principio.
├── app.js            Toda la lógica (vanilla, sin dependencias).
├── LICENSE           Licencia del proyecto (MIT).
├── LICENSE-lucide.txt  Licencia de los iconos (Lucide, ISC).
└── docs/             Esta documentación.
```

## 4. Parametrización / configuración

No necesita configuración. Los pocos valores ajustables están como constantes al
principio de `app.js`:

| Constante | Valor por defecto | Para qué |
|---|---|---|
| `v_formatos_ok` | `png, jpeg, webp, gif, bmp` | Tipos MIME admitidos al cargar |
| `v_max_bytes` | `20 * 1024 * 1024` (20 MB) | Tamaño máximo por imagen |
| `v_zoom_min` / `v_zoom_max` | `10` / `500` | Límites del zoom, en % |
| `v_factor_zoom` | `1.25` | Lo que cambia el zoom con cada pulsación de − o + |
| `v_hueco_lado` | `16` | Separación en «Lado a lado», en píxeles |
| `v_borde_lente` | `16` | Anchura del borde del cristal que curva el fondo, en píxeles |
| `v_fuerza_lente` | `22` | Cuánto lo curva, como mucho, en píxeles |

Otros valores iniciales (en el objeto `v_estado` de `app.js`): `modo` inicial
(`deslizador`), `opacidad` (50%) y `divisor` (50%).

Los **colores** se cambian al principio de `app.css`: cada variable lleva su valor
claro y su valor oscuro, `light-dark(claro, oscuro)`. Lo transparente que es el cristal
lo marcan `--c-cristal` (el borde) y `--c-cristal-centro` (donde va el texto). Si los
bajas, comprueba que los textos se siguen leyendo con una imagen blanca y otra negra.

La preferencia de **tema** se guarda en `localStorage` con la clave `ic_tema`
(`light` / `dark`). Si no hay valor, sigue al tema del sistema.

## 5. Notas técnicas

- **Imágenes de distinto tamaño**: se toma la **imagen A como referencia** y la B
  se ajusta a su tamaño para poder compararlas (sobre todo importa en el modo
  diferencia, que compara píxel a píxel). Cuando los tamaños no coinciden, la
  página lo avisa con un mensaje.
- **Modo diferencia**: se calcula con `<canvas>` y `getImageData`, restando canal
  a canal el valor absoluto. Se **cachea** y solo se recalcula cuando cambian las
  imágenes, no al mover el zoom.
- **Iconos y `file://`**: al abrir con doble clic (`file://`) el navegador bloquea
  un sprite SVG externo, así que los iconos que se usan van **incrustados** dentro
  del `index.html`.
- **Versión de los ficheros**: `index.html` carga `app.css` y `app.js` con un número de
  versión (`?v=3`). Cada vez
  que publiques cambios en alguno de los dos, sube ese número. Si no, quien haya entrado
  hace poco puede ver la página nueva con los estilos viejos durante unos 10 minutos.
- **Privacidad**: no hay ninguna petición a internet. Las imágenes se manejan en
  memoria con `URL.createObjectURL` (URLs `blob:` locales) que se liberan al
  cambiar o quitar una imagen.
- **Cristal**: el desenfoque lo pone el CSS (`backdrop-filter`). La curvatura del borde
  es un filtro SVG que `app.js` dibuja a la medida de cada pieza, y solo la admiten Chrome
  y Edge; en los demás navegadores queda el cristal desenfocado, sin curvatura.
- **Preferencias del sistema**: con «Reducir transparencia» las piezas se ven opacas, y
  con «Reducir movimiento» no se deslizan ni crecen. Lo primero no lo avisan todos los
  navegadores.
- **Soltar un solo fichero fuera de las zonas** no hace nada, para no perder lo cargado.
- **Navegador**: hace falta uno de 2024 o posterior, porque los colores usan
  `light-dark()`. Probado en Chrome; no se ha probado en Safari ni en Firefox.
