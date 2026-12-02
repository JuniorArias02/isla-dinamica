// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 JuniorArias02

/**
 * Revisión automática del código (ESLint) de todo el proyecto: `npm run revisar`.
 *
 * Hace cumplir las reglas de CONTRIBUIR.md que se pueden comprobar solas:
 *   - El núcleo no sabe en qué plataforma corre: sin gi://, sin resource://, sin el
 *     navegador ni Node (solo JavaScript estándar) y sin importar nada de plataformas/.
 *   - Capas: la interfaz no importa servicios ni el controlador; los servicios no importan
 *     la interfaz.
 *   - Nada de console.* fuera del registro, ningún catch vacío, nada de animar fuera del
 *     motor de movimiento de cada plataforma, y en Windows solo puente.js toca Tauri.
 */

import js from '@eslint/js';
import globals from 'globals';

/** Lo que el núcleo puede usar: JavaScript estándar, igual en GJS, el navegador y Node. */
const GLOBALES_NUCLEO = {
    console: 'readonly',
    TextEncoder: 'readonly',
    TextDecoder: 'readonly',
};

/** Globales que GJS y GNOME Shell ponen a disposición del código. */
const GLOBALES_GJS = {
    ...GLOBALES_NUCLEO,
    global: 'readonly',
    imports: 'readonly',
    log: 'readonly',
    logError: 'readonly',
    print: 'readonly',
    printerr: 'readonly',
    ARGV: 'readonly',
    setTimeout: 'readonly',
    clearTimeout: 'readonly',
    setInterval: 'readonly',
    clearInterval: 'readonly',
};

const REGLAS_COMUNES = {
    // Errores probables
    'no-unused-vars': ['error', {args: 'none', caughtErrors: 'none'}],
    'no-empty': ['error', {allowEmptyCatch: false}],
    'eqeqeq': ['error', 'always', {null: 'ignore'}],
    'no-var': 'error',
    'prefer-const': 'error',
    'no-shadow': ['error', {builtinGlobals: false}],
    // Reglas del proyecto
    'no-console': 'error',
    // Estilo
    'semi': ['error', 'always'],
    'quotes': ['error', 'single', {avoidEscape: true, allowTemplateLiterals: true}],
    'comma-dangle': ['error', 'always-multiline'],
    'no-trailing-spaces': 'error',
    'eol-last': 'error',
};

/** Partes internas de GNOME: solo plataformas/gnome/modulos/compat/internosGnome.js las usa. */
const INTERNOS_GNOME = ['_eventSource', '_clockDisplay', '_backgroundGroup', '_volumeInput', '_showNotification',
    '_notificationQueue', '_updateState'].map(property => ({
    property, message: 'Parte interna de GNOME: úsala a través de modulos/compat/internosGnome.js.',
}));

/** Capas dentro de una plataforma (ver CONTRIBUIR.md, "Capas"). */
function capas(raiz) {
    return [
        {
            files: [`${raiz}/ui/**/*.js`],
            rules: {'no-restricted-imports': ['error', {patterns: [
                {group: ['**/servicios/*', '**/servicios/**'], message: 'La interfaz no importa servicios: usa las acciones.'},
                {group: ['**/controlador.js'], message: 'La interfaz no importa el controlador: usa las acciones.'},
            ]}]},
        },
        {
            files: [`${raiz}/servicios/**/*.js`],
            rules: {'no-restricted-imports': ['error', {patterns: [
                // (las rutas resource:// son de GNOME, no de la isla)
                {group: ['**/ui/*', '**/ui/**', '!resource://**'], message: 'Un servicio no importa la interfaz.'},
                {group: ['**/controlador.js'], message: 'Un servicio no importa el controlador.'},
            ]}]},
        },
    ];
}

export default [
    {
        ignores: [
            'node_modules/', 'dist/',
            // Copias generadas por herramientas/sincronizar.mjs (se revisa el original).
            'plataformas/gnome/nucleo/', 'plataformas/gnome/navegador/', 'plataformas/windows/interfaz/nucleo/',
            'plataformas/gnome/schemas/', 'plataformas/windows/nativo/', 'plataformas/windows/pruebas/capturas/salida/',
        ],
    },
    js.configs.recommended,
    {
        files: ['**/*.js', '**/*.mjs'],
        languageOptions: {ecmaVersion: 2024, sourceType: 'module'},
        rules: REGLAS_COMUNES,
    },

    // ───── Núcleo: no sabe en qué plataforma corre ─────
    {
        files: ['nucleo/**/*.js'],
        languageOptions: {globals: GLOBALES_NUCLEO},
        rules: {
            'no-restricted-imports': ['error', {patterns: [
                {group: ['gi://*', 'resource://*', 'node:*', 'system', 'cairo'], message: 'El núcleo no depende de ninguna plataforma: pide lo que necesite con un contrato (nucleo/contratos.js).'},
                {group: ['**/plataformas/**'], message: 'El núcleo no importa nada de las plataformas.'},
            ]}],
        },
    },
    {
        files: ['nucleo/estado/controlador.js'],
        rules: {'no-restricted-imports': ['error', {patterns: [
            {group: ['gi://*', 'resource://*', 'node:*', '**/plataformas/**'], message: 'El controlador es lógica pura del núcleo.'},
        ]}]},
    },

    // ───── GNOME ─────
    {
        files: ['plataformas/gnome/**/*.js'],
        languageOptions: {globals: GLOBALES_GJS},
        rules: {
            'no-restricted-properties': ['error',
                {property: 'ease', message: 'Usa animar() o animarConResorte() de ui/movimiento.js.'},
                {property: 'ease_property', message: 'Usa animarPropiedad() de ui/movimiento.js.'},
                ...INTERNOS_GNOME,
            ],
        },
    },
    {
        files: ['plataformas/gnome/modulos/compat/internosGnome.js'],
        rules: {'no-restricted-properties': 'off'},
    },
    ...capas('plataformas/gnome/modulos'),

    // ───── Windows ─────
    {
        files: ['plataformas/windows/**/*.js', 'plataformas/windows/**/*.mjs'],
        languageOptions: {globals: globals.browser},
        rules: {
            'no-restricted-properties': ['error',
                {property: 'animate', message: 'Usa animar() o animarConResorte() de ui/movimiento.js.'},
                {property: '__TAURI__', message: 'Solo servicios/puente.js habla con Tauri.'},
            ],
        },
    },
    ...capas('plataformas/windows/interfaz'),

    // ───── Complemento del navegador: scripts clásicos; la consola del navegador es su registro ─────
    {
        files: ['plataformas/navegador/**/*.js'],
        languageOptions: {sourceType: 'script', globals: {...globals.browser, chrome: 'readonly'}},
        rules: {'no-console': ['error', {allow: ['warn']}]},
    },

    // ───── Excepciones: el único sitio donde se escribe en la consola, se anima o se habla con Tauri ─────
    {
        files: [
            'nucleo/registro.js', 'plataformas/gnome/modulos/registro.js', 'plataformas/gnome/modulos/ui/movimiento.js',
            'plataformas/windows/interfaz/ui/movimiento.js', 'plataformas/windows/interfaz/servicios/puente.js',
        ],
        rules: {'no-console': 'off', 'no-restricted-properties': 'off'},
    },
    {
        // Las excepciones de arriba no abren las partes internas de GNOME.
        files: ['plataformas/gnome/modulos/registro.js', 'plataformas/gnome/modulos/ui/movimiento.js'],
        rules: {'no-restricted-properties': ['error', ...INTERNOS_GNOME]},
    },

    // ───── Pruebas y herramientas: pueden escribir en la consola ─────
    {
        files: ['pruebas/**/*.js', 'herramientas/**/*.mjs', 'eslint.config.js', 'plataformas/windows/pruebas/**/*.{js,mjs}'],
        languageOptions: {globals: {...globals.node, ...globals.browser}},
        rules: {'no-console': 'off'},
    },
    {
        // La prueba aislada comprueba que la isla devuelve a GNOME sus partes internas.
        files: ['plataformas/gnome/pruebas/**/*.js', 'pruebas/conGjs.js'],
        languageOptions: {globals: {...GLOBALES_GJS, ...globals.node}},
        rules: {'no-console': 'off', 'no-restricted-properties': 'off'},
    },
];
