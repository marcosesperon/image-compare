/* ============================================================================
   Comparador de imágenes — lógica (JavaScript vanilla, sin dependencias).
   Todo ocurre en el navegador: las imágenes nunca se suben a ningún sitio.
   Convención: variables con prefijo v_, nombres en snake_case, en español.
   ============================================================================ */

(function () {
  'use strict';

  /* ---- Lo que admitimos ---- */
  var v_formatos_ok = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp'];
  var v_max_bytes = 20 * 1024 * 1024; // 20 MB por imagen

  /* ---- Zoom ---- */
  var v_zoom_min = 10;      // %
  var v_zoom_max = 500;     // %
  var v_factor_zoom = 1.25; // lo que cambia el zoom con cada pulsación de − o +

  /* Separación entre las dos imágenes en «lado a lado», en px de pantalla */
  var v_hueco_lado = 16;

  /* ---- Curvatura del cristal, en px ---- */
  var v_borde_lente = 16; // anchura del borde que curva lo que hay detrás
  var v_fuerza_lente = 22; // cuánto lo desplaza, como mucho, justo en el filo

  /* ---- Estado de la aplicación ----
     cada "hueco" (a / b) guarda: { img, nombre, bytes, ancho, alto, url } */
  var v_estado = {
    a: null,
    b: null,
    modo: 'deslizador',
    opacidad: 50,   // % de opacidad de A en el modo superposición
    zoom: 100,      // % sobre el tamaño real de la imagen de referencia
    ajuste_auto: true,
    divisor: 50     // posición del divisor del deslizador, en %
  };

  /* el modo diferencia es caro de calcular: lo guardamos y solo lo rehacemos
     cuando cambian las imágenes, no cada vez que se mueve el zoom */
  var v_cache_diff = null;

  /* ---- Atajos a los elementos del DOM ---- */
  var d = document;
  var el_arriba = d.getElementById('arriba');
  var el_abajo = d.getElementById('abajo');
  var el_mesa = d.getElementById('mesa');
  var el_visor = d.getElementById('visor');
  var el_mitades = d.getElementById('mitades');
  var el_error = d.getElementById('mensaje_error');
  var el_error_txt = d.getElementById('texto_error');
  var el_tamano = d.getElementById('mensaje_tamano');
  var el_tamano_txt = d.getElementById('texto_tamano');
  var el_modos = d.getElementById('modos');
  var el_pastilla = d.getElementById('pastilla');
  var el_control_opacidad = d.getElementById('control_opacidad');
  var el_rango_opacidad = d.getElementById('rango_opacidad');
  var el_valor_opacidad = d.getElementById('valor_opacidad');
  var el_control_zoom = d.getElementById('control_zoom');
  var el_valor_zoom = d.getElementById('valor_zoom');
  var el_btn_intercambiar = d.getElementById('btn_intercambiar');
  var el_btn_tema = d.getElementById('btn_tema');
  var v_tema_sistema = window.matchMedia('(prefers-color-scheme: dark)');

  /* =========================================================================
     Utilidades
     ========================================================================= */

  /* Pasa un número de bytes a un texto legible (KB o MB) */
  function formatear_tamano(v_bytes) {
    if (v_bytes >= 1024 * 1024) return (v_bytes / (1024 * 1024)).toFixed(2) + ' MB';
    return Math.round(v_bytes / 1024) + ' KB';
  }

  /* Comprueba que el fichero es una imagen admitida y no pasa del tamaño máximo.
     Devuelve un texto de error, o null si todo bien. */
  function validar_fichero(v_fichero) {
    var v_tipo_ok = v_formatos_ok.indexOf(v_fichero.type) !== -1;
    // algunos BMP llegan sin type fiable: tiramos de la extensión como respaldo
    var v_ext_ok = /\.(png|jpe?g|webp|gif|bmp)$/i.test(v_fichero.name);
    if (!v_tipo_ok && !v_ext_ok) {
      return 'El fichero «' + v_fichero.name + '» no es un formato admitido (PNG, JPEG, WebP, GIF o BMP).';
    }
    if (v_fichero.bytes_omitido !== true && v_fichero.size > v_max_bytes) {
      return 'La imagen «' + v_fichero.name + '» pesa ' + formatear_tamano(v_fichero.size) + ' y supera el máximo de 20 MB.';
    }
    return null;
  }

  function mostrar_error(v_texto) {
    el_error_txt.textContent = v_texto;
    el_error.hidden = false;
  }
  function ocultar_error() { el_error.hidden = true; }

  /* =========================================================================
     Carga de imágenes
     ========================================================================= */

  /* Lee un fichero, lo convierte en imagen y lo deja en el hueco 'a' o 'b' */
  function cargar_imagen(v_hueco, v_fichero) {
    ocultar_error();
    var v_error = validar_fichero(v_fichero);
    if (v_error) { mostrar_error(v_error); return; }

    var v_url = URL.createObjectURL(v_fichero);
    var v_img = new Image();
    v_img.onload = function () {
      // si ya había una imagen en este hueco, liberamos su URL anterior
      if (v_estado[v_hueco] && v_estado[v_hueco].url) {
        URL.revokeObjectURL(v_estado[v_hueco].url);
      }
      v_estado[v_hueco] = {
        img: v_img,
        nombre: v_fichero.name,
        bytes: v_fichero.size,
        ancho: v_img.naturalWidth,
        alto: v_img.naturalHeight,
        url: v_url
      };
      v_cache_diff = null; // cambió una imagen: el diff hay que recalcularlo
      pintar_ficha(v_hueco);
      v_estado.ajuste_auto = true; // al cargar, reencuadramos
      refrescar();
    };
    v_img.onerror = function () {
      URL.revokeObjectURL(v_url);
      mostrar_error('No se pudo leer la imagen «' + v_fichero.name + '». ¿Está dañada?');
    };
    v_img.src = v_url;
  }

  /* Carga dos ficheros soltados a la vez. El navegador no garantiza en qué orden llegan,
     así que van por nombre: «foto-1» a A y «foto-2» a B. */
  function cargar_pareja(v_ficheros) {
    if (v_ficheros.length > 2) {
      mostrar_error('Has soltado ' + v_ficheros.length + ' ficheros. Suelta una imagen, o dos para compararlas.');
      return;
    }
    var v_pareja = Array.from(v_ficheros).sort(function (v_uno, v_otro) {
      return v_uno.name.localeCompare(v_otro.name, 'es', { numeric: true });
    });
    // miramos las dos antes de cargar ninguna, para no dejar la pareja a medias
    var v_error = validar_fichero(v_pareja[0]) || validar_fichero(v_pareja[1]);
    if (v_error) { mostrar_error(v_error); return; }
    cargar_imagen('a', v_pareja[0]);
    cargar_imagen('b', v_pareja[1]);
  }

  /* Quita la imagen de un hueco y vuelve a mostrar la zona de soltar */
  function quitar_imagen(v_hueco) {
    if (v_estado[v_hueco] && v_estado[v_hueco].url) {
      URL.revokeObjectURL(v_estado[v_hueco].url);
    }
    v_estado[v_hueco] = null;
    v_cache_diff = null;
    pintar_ficha(v_hueco);
    refrescar();
  }

  /* Pone al día un hueco: su ficha en la barra y su mitad de la mesa, que enseña
     la imagen entera o, si está vacío, la zona de soltar */
  function pintar_ficha(v_hueco) {
    var v_datos = v_estado[v_hueco];
    var el_nombre = d.getElementById('nombre_' + v_hueco);
    var el_previa = d.getElementById('previa_' + v_hueco);
    d.getElementById('zona_' + v_hueco).hidden = !!v_datos;
    d.getElementById('sin_' + v_hueco).hidden = !!v_datos;
    d.getElementById('info_' + v_hueco).hidden = !v_datos;
    el_previa.hidden = !v_datos;
    if (!v_datos) { el_previa.removeAttribute('src'); return; }

    el_previa.src = v_datos.url;
    el_nombre.textContent = v_datos.nombre;
    el_nombre.title = v_datos.nombre; // en la barra puede salir cortado
    d.getElementById('meta_' + v_hueco).textContent =
      v_datos.ancho + ' × ' + v_datos.alto + ' px · ' + formatear_tamano(v_datos.bytes);
  }

  /* =========================================================================
     Medidas y zoom
     ========================================================================= */

  /* Mide el área útil del visor (sin el relleno interior) */
  function medir_area_visor() {
    var v_estilo = getComputedStyle(el_visor);
    var v_pad_x = parseFloat(v_estilo.paddingLeft) + parseFloat(v_estilo.paddingRight);
    var v_pad_y = parseFloat(v_estilo.paddingTop) + parseFloat(v_estilo.paddingBottom);
    return {
      w: Math.max(50, el_visor.clientWidth - v_pad_x),
      h: Math.max(50, el_visor.clientHeight - v_pad_y)
    };
  }

  /* Dimensiones de referencia de la comparación: mandan las de la imagen A
     (a B la ajustamos a ese tamaño). Si solo hay B, mandan las de B. */
  function dimensiones_base() {
    if (v_estado.a) return { w: v_estado.a.ancho, h: v_estado.a.alto };
    if (v_estado.b) return { w: v_estado.b.ancho, h: v_estado.b.alto };
    return { w: 0, h: 0 };
  }

  /* Calcula el zoom que hace que todo quepa en el visor (nunca por encima del 100%).
     v_hueco_fijo son los píxeles de ancho que no crecen con el zoom. */
  function calcular_zoom_ajuste(v_ancho_total, v_alto_total, v_hueco_fijo) {
    var v_area = medir_area_visor();
    var v_factor = Math.min((v_area.w - v_hueco_fijo) / v_ancho_total, v_area.h / v_alto_total);
    var v_zoom = Math.floor(v_factor * 100);
    return Math.max(v_zoom_min, Math.min(100, v_zoom));
  }

  /* =========================================================================
     Pintado del visor según el modo
     ========================================================================= */

  function refrescar() {
    actualizar_controles();

    var v_hay_dos = !!(v_estado.a && v_estado.b);

    // Aviso de tamaños distintos (solo cuando hay dos imágenes)
    if (v_hay_dos && (v_estado.a.ancho !== v_estado.b.ancho || v_estado.a.alto !== v_estado.b.alto)) {
      el_tamano_txt.textContent =
        'Tamaños distintos (A: ' + v_estado.a.ancho + '×' + v_estado.a.alto +
        ', B: ' + v_estado.b.ancho + '×' + v_estado.b.alto +
        '). B se ajusta al tamaño de A.';
      el_tamano.hidden = false;
    } else {
      el_tamano.hidden = true;
    }

    // Sin las dos imágenes se ven las dos mitades; con las dos, la comparación
    el_mitades.hidden = v_hay_dos;
    el_visor.hidden = !v_hay_dos;
    if (!v_hay_dos) {
      el_visor.innerHTML = '';
      el_valor_zoom.textContent = '—';
      return;
    }

    pintar_modo();
  }

  /* Muestra, oculta o deshabilita los controles que dependen del estado */
  function actualizar_controles() {
    el_control_opacidad.hidden = (v_estado.modo !== 'superposicion');
    el_control_zoom.disabled = !(v_estado.a && v_estado.b);
    el_btn_intercambiar.disabled = !(v_estado.a || v_estado.b);
  }

  /* Construye el contenido del visor para el modo activo y aplica el zoom */
  function pintar_modo() {
    var v_base = dimensiones_base();

    // Vaciamos el visor antes de medirlo: si tenía barras de desplazamiento, restarían sitio
    el_visor.innerHTML = '';

    // Si toca reencuadrar, calculamos el zoom de ajuste ahora que sabemos el tamaño
    if (v_estado.ajuste_auto) {
      // En "lado a lado" hay que meter las dos columnas y el hueco que las separa
      v_estado.zoom = (v_estado.modo === 'lado')
        ? calcular_zoom_ajuste(v_base.w * 2, v_base.h, v_hueco_lado)
        : calcular_zoom_ajuste(v_base.w, v_base.h, 0);
    }
    el_valor_zoom.textContent = v_estado.zoom + '%';

    var v_escala = v_estado.zoom / 100;
    var v_fw = Math.round(v_base.w * v_escala);
    var v_fh = Math.round(v_base.h * v_escala);

    el_visor.classList.toggle('is-pixelado', v_estado.zoom > 100);

    if (v_estado.modo === 'deslizador') pintar_deslizador(v_fw, v_fh);
    else if (v_estado.modo === 'lado') pintar_lado(v_fw, v_fh);
    else if (v_estado.modo === 'superposicion') pintar_superposicion(v_fw, v_fh);
    else if (v_estado.modo === 'diferencia') pintar_diferencia(v_base, v_fw, v_fh);
  }

  /* Crea un <img> de un hueco listo para colocar como capa */
  function crear_capa(v_hueco, v_clase) {
    var v_img = new Image();
    v_img.src = v_estado[v_hueco].url;
    v_img.className = 'ic-layer ' + (v_clase || '');
    v_img.alt = (v_hueco === 'a' ? 'Imagen A' : 'Imagen B');
    v_img.draggable = false;
    return v_img;
  }

  /* Marco base con sus variables de tamaño (--_fw / --_fh) */
  function crear_marco(v_fw, v_fh) {
    var v_marco = d.createElement('div');
    v_marco.className = 'ic-frame';
    v_marco.style.setProperty('--_fw', v_fw + 'px');
    v_marco.style.setProperty('--_fh', v_fh + 'px');
    return v_marco;
  }

  /* La letra A o B, en su color, para ponerla encima de su imagen */
  function crear_etiqueta(v_hueco) {
    var v_span = d.createElement('span');
    v_span.className = 'ic-letra ic-letra--sobre ic-letra--' + v_hueco;
    v_span.textContent = v_hueco.toUpperCase();
    return v_span;
  }

  /* --- Modo deslizador: B al fondo, A recortada por un divisor arrastrable --- */
  function pintar_deslizador(v_fw, v_fh) {
    var v_marco = crear_marco(v_fw, v_fh);

    v_marco.appendChild(crear_capa('b', 'ic-layer--b'));
    v_marco.appendChild(crear_etiqueta('b'));

    // La letra A va dentro del recorte: así cada letra se tapa a la vez que su imagen
    var v_clip = d.createElement('div');
    v_clip.className = 'ic-clip';
    v_clip.style.setProperty('--_split', v_estado.divisor + '%');
    v_clip.appendChild(crear_capa('a', 'ic-layer--a'));
    v_clip.appendChild(crear_etiqueta('a'));
    v_marco.appendChild(v_clip);

    var v_handle = d.createElement('div');
    v_handle.className = 'ic-handle';
    v_handle.style.setProperty('--_split', v_estado.divisor + '%');
    v_handle.setAttribute('role', 'slider');
    v_handle.setAttribute('aria-label', 'Posición del divisor');
    v_handle.setAttribute('aria-valuemin', '0');
    v_handle.setAttribute('aria-valuemax', '100');
    v_handle.setAttribute('aria-valuenow', String(Math.round(v_estado.divisor)));
    v_handle.tabIndex = 0;
    v_handle.innerHTML =
      '<span class="ic-handle__grip ic-cristal">' +
      '<svg class="ic-icono" aria-hidden="true"><use href="#i-chevron-left"/></svg>' +
      '<svg class="ic-icono" aria-hidden="true"><use href="#i-chevron-right"/></svg></span>';
    v_marco.appendChild(v_handle);

    el_visor.appendChild(v_marco);
    aplicar_lente(v_handle.firstChild, 'lente_tirador');
    activar_arrastre_divisor(v_marco, v_clip, v_handle);
  }

  /* Deja mover el divisor con ratón, dedo o teclado */
  function activar_arrastre_divisor(v_marco, v_clip, v_handle) {
    function fijar_desde_x(v_x_cliente) {
      var v_rect = v_marco.getBoundingClientRect();
      var v_pct = ((v_x_cliente - v_rect.left) / v_rect.width) * 100;
      v_pct = Math.max(0, Math.min(100, v_pct));
      v_estado.divisor = v_pct;
      v_clip.style.setProperty('--_split', v_pct + '%');
      v_handle.style.setProperty('--_split', v_pct + '%');
      v_handle.setAttribute('aria-valuenow', String(Math.round(v_pct)));
    }

    function al_mover(v_ev) {
      var v_x = v_ev.touches ? v_ev.touches[0].clientX : v_ev.clientX;
      fijar_desde_x(v_x);
      v_ev.preventDefault();
    }
    function al_soltar() {
      d.removeEventListener('mousemove', al_mover);
      d.removeEventListener('mouseup', al_soltar);
      d.removeEventListener('touchmove', al_mover);
      d.removeEventListener('touchend', al_soltar);
    }
    function al_empezar(v_ev) {
      al_mover(v_ev);
      d.addEventListener('mousemove', al_mover);
      d.addEventListener('mouseup', al_soltar);
      d.addEventListener('touchmove', al_mover, { passive: false });
      d.addEventListener('touchend', al_soltar);
    }

    v_handle.addEventListener('mousedown', al_empezar);
    v_handle.addEventListener('touchstart', al_empezar, { passive: false });
    v_marco.addEventListener('mousedown', al_empezar);

    // Teclado: flechas para mover el divisor
    v_handle.addEventListener('keydown', function (v_ev) {
      var v_paso = v_ev.shiftKey ? 10 : 2;
      if (v_ev.key === 'ArrowLeft') { v_estado.divisor = Math.max(0, v_estado.divisor - v_paso); }
      else if (v_ev.key === 'ArrowRight') { v_estado.divisor = Math.min(100, v_estado.divisor + v_paso); }
      else return;
      v_clip.style.setProperty('--_split', v_estado.divisor + '%');
      v_handle.style.setProperty('--_split', v_estado.divisor + '%');
      v_handle.setAttribute('aria-valuenow', String(Math.round(v_estado.divisor)));
      v_ev.preventDefault();
    });
  }

  /* --- Modo lado a lado: las dos imágenes en paralelo --- */
  function pintar_lado(v_fw, v_fh) {
    var v_fila = d.createElement('div');
    v_fila.className = 'ic-side';
    v_fila.style.setProperty('--_hueco', v_hueco_lado + 'px');

    ['a', 'b'].forEach(function (v_hueco) {
      var v_marco = crear_marco(v_fw, v_fh);
      v_marco.appendChild(crear_capa(v_hueco, ''));
      v_marco.appendChild(crear_etiqueta(v_hueco));
      v_fila.appendChild(v_marco);
    });

    el_visor.appendChild(v_fila);
  }

  /* --- Modo superposición: B al fondo, A encima con opacidad regulable --- */
  function pintar_superposicion(v_fw, v_fh) {
    var v_marco = crear_marco(v_fw, v_fh);
    v_marco.appendChild(crear_capa('b', 'ic-layer--b'));
    var v_capa_a = crear_capa('a', 'ic-layer--a');
    v_capa_a.style.opacity = (v_estado.opacidad / 100);
    v_marco.appendChild(v_capa_a);
    v_marco.appendChild(crear_etiqueta('a'));
    v_marco.appendChild(crear_etiqueta('b'));
    el_visor.appendChild(v_marco);
  }

  /* --- Modo diferencia: resalta los píxeles que cambian entre A y B --- */
  function pintar_diferencia(v_base, v_fw, v_fh) {
    if (!v_cache_diff) v_cache_diff = calcular_diferencia(v_base.w, v_base.h);
    var v_canvas = v_cache_diff.cloneNode(true);
    // cloneNode no copia el contenido del canvas: lo repintamos desde el original
    v_canvas.getContext('2d').drawImage(v_cache_diff, 0, 0);
    v_canvas.className = 'ic-layer';
    v_canvas.style.width = v_fw + 'px';
    v_canvas.style.height = v_fh + 'px';
    v_canvas.style.position = 'static';

    var v_env = d.createElement('div');
    v_env.className = 'ic-frame';
    v_env.style.setProperty('--_fw', v_fw + 'px');
    v_env.style.setProperty('--_fh', v_fh + 'px');
    v_canvas.style.inset = '0';
    v_canvas.style.position = 'absolute';
    v_env.appendChild(v_canvas);
    el_visor.appendChild(v_env);
  }

  /* Dibuja A y B (ajustada al tamaño de A) y calcula el valor absoluto de la
     diferencia por canal. Donde son idénticas sale negro; donde cambian, brilla. */
  function calcular_diferencia(v_w, v_h) {
    var v_canvas_a = dibujar_en_canvas(v_estado.a.img, v_w, v_h);
    var v_canvas_b = dibujar_en_canvas(v_estado.b.img, v_w, v_h);
    var v_datos_a = v_canvas_a.getContext('2d').getImageData(0, 0, v_w, v_h);
    var v_datos_b = v_canvas_b.getContext('2d').getImageData(0, 0, v_w, v_h);
    var a = v_datos_a.data;
    var b = v_datos_b.data;
    for (var i = 0; i < a.length; i += 4) {
      a[i]     = Math.abs(a[i]     - b[i]);     // rojo
      a[i + 1] = Math.abs(a[i + 1] - b[i + 1]); // verde
      a[i + 2] = Math.abs(a[i + 2] - b[i + 2]); // azul
      a[i + 3] = 255;                           // opaco
    }
    var v_salida = d.createElement('canvas');
    v_salida.width = v_w;
    v_salida.height = v_h;
    v_salida.getContext('2d').putImageData(v_datos_a, 0, 0);
    return v_salida;
  }

  /* Pinta una imagen estirada a un tamaño concreto y devuelve el canvas */
  function dibujar_en_canvas(v_img, v_w, v_h) {
    var v_canvas = d.createElement('canvas');
    v_canvas.width = v_w;
    v_canvas.height = v_h;
    v_canvas.getContext('2d').drawImage(v_img, 0, 0, v_w, v_h);
    return v_canvas;
  }

  /* =========================================================================
     Cristal: huecos, pastilla y curvatura de los bordes
     ========================================================================= */

  /* Las piezas de cristal flotan encima de la mesa. Le decimos cuánto ocupan arriba y
     abajo para que la imagen ajustada, o sus esquinas si está ampliada, no queden tapadas */
  function recolocar_cristal() {
    el_mesa.style.setProperty('--_arriba', el_arriba.offsetHeight + 'px');
    el_mesa.style.setProperty('--_abajo', el_abajo.offsetHeight + 'px');
    colocar_pastilla();
    d.querySelectorAll('.ic-flota .ic-cristal').forEach(function (v_pieza, v_i) {
      aplicar_lente(v_pieza, 'lente_' + v_i);
    });
    if (v_estado.ajuste_auto && v_estado.a && v_estado.b) pintar_modo();
  }

  /* Lleva la pastilla debajo del modo elegido (el deslizamiento lo pone el CSS) */
  function colocar_pastilla() {
    var v_modo = el_modos.querySelector(':checked').parentNode;
    el_pastilla.style.left = v_modo.offsetLeft + 'px';
    el_pastilla.style.width = v_modo.offsetWidth + 'px';
  }

  /* Curva lo que se ve a través del borde de una pieza, como haría un cristal grueso.
     Se hace con un filtro SVG, a la medida de cada pieza. Solo los navegadores de la
     familia Chrome lo admiten aquí (y solo ellos tienen userAgentData); en los demás
     queda el desenfoque del CSS. */
  function aplicar_lente(v_pieza, v_id) {
    var v_w = v_pieza.offsetWidth;
    var v_h = v_pieza.offsetHeight;
    if (!navigator.userAgentData || !v_w) return;

    var v_medida = v_w + 'x' + v_h;
    var v_filtro = d.getElementById(v_id);
    if (!v_filtro) {
      v_filtro = d.createElementNS('http://www.w3.org/2000/svg', 'filter');
      v_filtro.id = v_id;
      d.getElementById('lentes').appendChild(v_filtro);
    }
    if (v_filtro.getAttribute('data-medida') !== v_medida) {
      var v_caja = 'x="0" y="0" width="' + v_w + '" height="' + v_h + '"';
      v_filtro.setAttribute('data-medida', v_medida);
      v_filtro.setAttribute('filterUnits', 'userSpaceOnUse');
      v_filtro.setAttribute('color-interpolation-filters', 'sRGB');
      ['x', 'y'].forEach(function (v_eje) { v_filtro.setAttribute(v_eje, 0); });
      v_filtro.setAttribute('width', v_w);
      v_filtro.setAttribute('height', v_h);
      v_filtro.innerHTML =
        '<feImage ' + v_caja + ' preserveAspectRatio="none" result="mapa" href="' + dibujar_mapa_lente(v_pieza, v_w, v_h) + '"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="mapa" scale="' + (v_fuerza_lente * 2) + '" xChannelSelector="R" yChannelSelector="G"/>';
    }
    v_pieza.style.setProperty('--_lente', 'url(#' + v_id + ')');
  }

  /* Dibuja el mapa que le dice al filtro de dónde coger cada píxel: el rojo es el
     desplazamiento horizontal y el verde el vertical (128 = quieto). En el centro no se
     mueve nada; hacia el filo, cada vez más, cogiendo lo que hay más adentro. */
  function dibujar_mapa_lente(v_pieza, v_w, v_h) {
    var v_radio = Math.min(parseFloat(getComputedStyle(v_pieza).borderTopLeftRadius), v_w / 2, v_h / 2);
    var v_canvas = d.createElement('canvas');
    v_canvas.width = v_w;
    v_canvas.height = v_h;
    var v_ctx = v_canvas.getContext('2d');
    var v_mapa = v_ctx.createImageData(v_w, v_h);

    for (var y = 0; y < v_h; y++) {
      for (var x = 0; x < v_w; x++) {
        // vector desde el esqueleto de la pieza (lo que queda al quitarle el radio)
        var v_cx = x + 0.5 - Math.max(v_radio, Math.min(v_w - v_radio, x + 0.5));
        var v_cy = y + 0.5 - Math.max(v_radio, Math.min(v_h - v_radio, y + 0.5));
        var v_dist = Math.sqrt(v_cx * v_cx + v_cy * v_cy) || 1;
        var v_cerca = Math.max(0, Math.min(1, 1 - (v_radio - v_dist) / v_borde_lente));
        var v_mueve = 127 * v_cerca * v_cerca / v_dist;
        var v_i = (y * v_w + x) * 4;
        v_mapa.data[v_i] = 128 - v_cx * v_mueve;
        v_mapa.data[v_i + 1] = 128 - v_cy * v_mueve;
        v_mapa.data[v_i + 2] = 128;
        v_mapa.data[v_i + 3] = 255;
      }
    }
    v_ctx.putImageData(v_mapa, 0, 0);
    return v_canvas.toDataURL();
  }

  /* =========================================================================
     Controles (zoom, opacidad, modo, intercambio, tema)
     ========================================================================= */

  /* Pone un zoom elegido a mano: a partir de aquí ya no se reencuadra solo.
     Los botones que llegan aquí solo están activos con las dos imágenes. */
  function fijar_zoom(v_zoom) {
    v_estado.zoom = Math.max(v_zoom_min, Math.min(v_zoom_max, Math.round(v_zoom)));
    v_estado.ajuste_auto = false;
    var v_punto = mirar_centro();
    pintar_modo();
    volver_a_centrar(v_punto);
  }

  /* Centro de la zona del visor que no tapa el cristal, en px de la ventana */
  function centro_visor() {
    var v_rect = el_visor.getBoundingClientRect();
    var v_estilo = getComputedStyle(el_visor);
    var v_area = medir_area_visor();
    return {
      x: v_rect.left + parseFloat(v_estilo.paddingLeft) + v_area.w / 2,
      y: v_rect.top + parseFloat(v_estilo.paddingTop) + v_area.h / 2
    };
  }

  /* Apunta qué punto de la imagen está en el centro, en proporción a su tamaño.
     En «lado a lado» hay dos marcos: nos quedamos con el que pasa por el centro. */
  function mirar_centro() {
    var v_centro = centro_visor();
    var v_marcos = el_visor.querySelectorAll('.ic-frame');
    var v_cual = (v_marcos.length > 1 && v_marcos[1].getBoundingClientRect().left <= v_centro.x) ? 1 : 0;
    var v_rect = v_marcos[v_cual].getBoundingClientRect();
    return {
      marco: v_cual,
      x: (v_centro.x - v_rect.left) / v_rect.width,
      y: (v_centro.y - v_rect.top) / v_rect.height
    };
  }

  /* Desplaza el visor para que ese mismo punto vuelva a quedar en el centro */
  function volver_a_centrar(v_punto) {
    var v_centro = centro_visor();
    var v_rect = el_visor.querySelectorAll('.ic-frame')[v_punto.marco].getBoundingClientRect();
    el_visor.scrollLeft += v_rect.left + v_rect.width * v_punto.x - v_centro.x;
    el_visor.scrollTop += v_rect.top + v_rect.height * v_punto.y - v_centro.y;
  }

  /* =========================================================================
     Enganche de eventos
     ========================================================================= */

  /* Resalta las zonas que van a recibir lo que se está arrastrando */
  function marcar_zonas(v_huecos) {
    ['a', 'b'].forEach(function (v_hueco) {
      d.getElementById('zona_' + v_hueco).classList.toggle('is-drag-over', v_huecos.indexOf(v_hueco) !== -1);
    });
  }

  function conectar_zona(v_hueco) {
    var v_zona = d.getElementById('zona_' + v_hueco);

    // El selector de la zona vacía y el del botón Cambiar hacen lo mismo. Al acabar
    // se vacían, para que elegir otra vez el mismo fichero también cuente como cambio.
    ['file_' + v_hueco, 'file_' + v_hueco + '_rep'].forEach(function (v_id) {
      d.getElementById(v_id).addEventListener('change', function () {
        if (this.files && this.files[0]) cargar_imagen(v_hueco, this.files[0]);
        this.value = '';
      });
    });

    // Arrastrar y soltar una imagen sobre la zona (si vienen varias, ver conectar_soltar)
    v_zona.addEventListener('dragover', function (v_ev) {
      if (v_ev.dataTransfer.items.length > 1) return;
      v_ev.preventDefault();
      marcar_zonas([v_hueco]);
    });
    v_zona.addEventListener('drop', function (v_ev) {
      if (v_ev.dataTransfer.files.length === 1) cargar_imagen(v_hueco, v_ev.dataTransfer.files[0]);
    });

    d.getElementById('quitar_' + v_hueco).addEventListener('click', function () {
      quitar_imagen(v_hueco);
    });
  }

  /* Lo que se suelta en cualquier punto de la página: dos imágenes a la vez cargan A y B.
     Una sola fuera de su zona no hace nada; sin esto, el navegador la abriría y se
     perdería lo cargado. */
  function conectar_soltar() {
    d.addEventListener('dragover', function (v_ev) {
      if (v_ev.defaultPrevented) return; // una sola, encima de su zona
      v_ev.preventDefault();
      var v_varias = v_ev.dataTransfer.items.length > 1;
      marcar_zonas(v_varias ? ['a', 'b'] : []);
      v_ev.dataTransfer.dropEffect = v_varias ? 'copy' : 'none';
    });
    // Al salir de la ventana o cancelar. Si solo se pasa de un elemento a otro, el
    // siguiente dragover las vuelve a marcar al momento.
    d.addEventListener('dragleave', function () { marcar_zonas([]); });
    d.addEventListener('drop', function (v_ev) {
      v_ev.preventDefault();
      marcar_zonas([]);
      if (v_ev.dataTransfer.files.length > 1) cargar_pareja(v_ev.dataTransfer.files);
    });
  }

  function conectar_controles() {
    // Modos
    el_modos.addEventListener('change', function (v_ev) {
      if (v_ev.target.name === 'modo') {
        v_estado.modo = v_ev.target.value;
        v_estado.ajuste_auto = true; // cada modo se reencuadra
        colocar_pastilla();
        refrescar();
      }
    });

    // Opacidad
    el_rango_opacidad.addEventListener('input', function () {
      v_estado.opacidad = parseInt(this.value, 10);
      el_valor_opacidad.textContent = v_estado.opacidad + '%';
      var v_capa_a = el_visor.querySelector('.ic-layer--a');
      if (v_capa_a) v_capa_a.style.opacity = (v_estado.opacidad / 100);
    });

    // Zoom
    d.getElementById('btn_menos').addEventListener('click', function () {
      fijar_zoom(v_estado.zoom / v_factor_zoom);
    });
    d.getElementById('btn_mas').addEventListener('click', function () {
      fijar_zoom(v_estado.zoom * v_factor_zoom);
    });
    d.getElementById('btn_ajustar').addEventListener('click', function () {
      v_estado.ajuste_auto = true;
      pintar_modo();
    });
    d.getElementById('btn_real').addEventListener('click', function () {
      fijar_zoom(100);
    });

    // Intercambiar A <-> B
    el_btn_intercambiar.addEventListener('click', intercambiar);

    // Tema claro / oscuro (también puede cambiar el del sistema con la página abierta)
    el_btn_tema.addEventListener('click', alternar_tema);
    v_tema_sistema.addEventListener('change', rotular_boton_tema);
  }

  /* Intercambia las dos imágenes y sus fichas */
  function intercambiar() {
    var v_tmp = v_estado.a;
    v_estado.a = v_estado.b;
    v_estado.b = v_tmp;
    v_cache_diff = null;

    pintar_ficha('a');
    pintar_ficha('b');
    v_estado.ajuste_auto = true;
    refrescar();
  }

  /* Manda la elección guardada; si no hay, el tema del sistema */
  function es_tema_oscuro() {
    var v_elegido = d.documentElement.getAttribute('data-theme');
    return v_elegido ? v_elegido === 'dark' : v_tema_sistema.matches;
  }

  /* El botón dice a qué tema se va a pasar, no el que está puesto */
  function rotular_boton_tema() {
    var v_rotulo = es_tema_oscuro() ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
    el_btn_tema.setAttribute('aria-label', v_rotulo);
    el_btn_tema.title = v_rotulo;
  }

  /* Alterna entre claro y oscuro y recuerda la elección */
  function alternar_tema() {
    var v_nuevo = es_tema_oscuro() ? 'light' : 'dark';
    d.documentElement.setAttribute('data-theme', v_nuevo);
    try { localStorage.setItem('ic_tema', v_nuevo); } catch (e) { /* sin memoria, da igual */ }
    rotular_boton_tema();
  }

  /* =========================================================================
     Arranque
     ========================================================================= */

  function iniciar() {
    conectar_zona('a');
    conectar_zona('b');
    conectar_soltar();
    conectar_controles();

    // Si cambia la ventana o alguna pieza de cristal (un nombre más largo, un aviso que
    // aparece o se va), lo recolocamos todo y reencuadramos si está en modo ajuste
    var v_vigia = new ResizeObserver(recolocar_cristal);
    [d.body, el_arriba, el_abajo].concat(Array.from(d.querySelectorAll('.ic-flota .ic-cristal')))
      .forEach(function (v_pieza) { v_vigia.observe(v_pieza, { box: 'border-box' }); });

    rotular_boton_tema();
    refrescar();
  }

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();

})();
