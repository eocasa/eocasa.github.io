<?php
/**
 * Helper PHP para insertar el Arbol de Navidad 3D transparente.
 *
 * Uso rapido (1 linea antes de </body> en cualquier archivo .php):
 *   <?php include __DIR__ . '/arbol-navidad/arbol-navidad.php'; ?>
 *
 * Opcional: personalizar antes del include:
 *   <?php
 *     $arbolConfig = [
 *       'posicion'      => 'derecha', // 'derecha' | 'izquierda'
 *       'ancho'         => 300,       // px
 *       'nieve'         => true,
 *       'suelo'         => false,
 *       'controles'     => false,
 *       'interactivo'   => false,
 *       'soloNavidad'   => false,     // true = solo del 1 de Dic al 6 de Ene
 *       'ocultarMovil'  => false,
 *       'zIndex'        => 999999,
 *     ];
 *     include __DIR__ . '/arbol-navidad/arbol-navidad.php';
 *   ?>
 */

$anDefaults = [
    'posicion'     => 'derecha',
    'ancho'        => 300,
    'alto'         => null,
    'margenX'      => 8,
    'margenY'      => 0,
    'nieve'        => true,
    'suelo'        => false,
    'controles'    => false,
    'interactivo'  => false,
    'soloNavidad'  => false,
    'ocultarMovil' => false,
    'zIndex'       => 999999,
    'src'          => null, // Ruta manual opcional a arbol-navidad.js
];

$anCfg = array_merge($anDefaults, (isset($arbolConfig) && is_array($arbolConfig)) ? $arbolConfig : []);

// Si soloNavidad esta activo, ni siquiera imprime el <script> fuera de temporada
if (!empty($anCfg['soloNavidad'])) {
    $mes = (int) date('n');
    $dia = (int) date('j');
    if (!($mes === 12 || ($mes === 1 && $dia <= 6))) {
        return;
    }
}

// Calcular automaticamente la URL publica hacia arbol-navidad.js
$anScriptUrl = $anCfg['src'];
if (empty($anScriptUrl)) {
    $docRoot = isset($_SERVER['DOCUMENT_ROOT']) ? str_replace('\\', '/', realpath($_SERVER['DOCUMENT_ROOT'])) : '';
    $dirPath = str_replace('\\', '/', __DIR__);
    if ($docRoot !== '' && strpos($dirPath, $docRoot) === 0) {
        $rel = ltrim(substr($dirPath, strlen($docRoot)), '/');
        $anScriptUrl = '/' . ($rel !== '' ? $rel . '/' : '') . 'arbol-navidad.js';
    } else {
        $anScriptUrl = 'arbol-navidad/arbol-navidad.js';
    }
}

$anBool = function ($v) {
    return $v ? 'true' : 'false';
};

$anAttrs = [
    'src'                => $anScriptUrl,
    'data-posicion'      => (string) $anCfg['posicion'],
    'data-ancho'         => (string) (int) $anCfg['ancho'],
    'data-margen-x'      => (string) (int) $anCfg['margenX'],
    'data-margen-y'      => (string) (int) $anCfg['margenY'],
    'data-nieve'         => $anBool($anCfg['nieve']),
    'data-suelo'         => $anBool($anCfg['suelo']),
    'data-controles'     => $anBool($anCfg['controles']),
    'data-interactivo'   => $anBool($anCfg['interactivo']),
    'data-solo-navidad'  => $anBool($anCfg['soloNavidad']),
    'data-ocultar-movil' => $anBool($anCfg['ocultarMovil']),
    'data-zindex'        => (string) (int) $anCfg['zIndex'],
];

if ($anCfg['alto'] !== null) {
    $anAttrs['data-alto'] = (string) (int) $anCfg['alto'];
}

$anAttrStr = '';
foreach ($anAttrs as $k => $v) {
    $anAttrStr .= ' ' . $k . '="' . htmlspecialchars($v, ENT_QUOTES, 'UTF-8') . '"';
}

echo "<script{$anAttrStr} defer></script>\n";
