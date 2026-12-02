/**
 * @fileoverview Pantalla de Mapa interactivo.
 * Utiliza `react-native-webview` para inyectar un mapa de Leaflet (OpenStreetMap).
 * Integra geolocalización del usuario, consumo de múltiples endpoints de la API 
 * en paralelo, filtrado por cercanía y un puente de comunicación bidireccional 
 * para navegar a los detalles de cada lugar desde los popups del mapa web.
 *
 * @requires react-native-webview
 * @requires expo-location
 * @requires expo-router
 */

import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, ScrollView } from 'react-native';
import WebView from 'react-native-webview';
import * as Location from 'expo-location';
import { API_URL } from '../../api';
import { Colors } from "../../constants/Styles";
import { useRouter } from 'expo-router';

/**
 * Configuración centralizada de las categorías mostradas en el mapa.
 * @constant {CategoriaMapa[]}
 */
const CATEGORIAS = [
    { key: 'gastronomico', label: 'Gastronomía', color: Colors.textColor, emoji: '🍽️', ruta: 'gastronomicos' },
    { key: 'balneario', label: 'Balnearios', color: Colors.textColor, emoji: '🏖️', ruta: 'balnearios' },
    { key: 'alojamiento', label: 'Alojamientos', color: Colors.textColor, emoji: '🏢', ruta: 'alojamientos' },
    { key: 'actividad', label: 'Actividades', color: Colors.textColor, emoji: '🎳', ruta: 'actividades' },
    { key: 'complejo', label: 'Complejos', color: Colors.textColor, emoji: '🏕️', ruta: 'complejos' },
];

/**
 * Calcula la distancia entre dos coordenadas geográficas utilizando la fórmula de Haversine.
 * 
 * @param {number} lat1 - Latitud del punto origen.
 * @param {number} lon1 - Longitud del punto origen.
 * @param {number} lat2 - Latitud del punto destino.
 * @param {number} lon2 - Longitud del punto destino.
 * @returns {number} La distancia calculada en kilómetros.
 */
/**
 * Componente principal del Mapa.
 * 
 * @returns {JSX.Element} Vista que contiene el mapa web embebido y controles nativos superpuestos.
 */
export default function Mapa() {
    const router = useRouter();
    const [location, setLocation] = useState(null);
    const [errorMsg, setErrorMsg] = useState(null);
    const [loadingLocation, setLoadingLocation] = useState(true);
    const [loadingPlaces, setLoadingPlaces] = useState(true);
    const [lugares, setLugares] = useState([]);
    const [filtros, setFiltros] = useState(
        Object.fromEntries(CATEGORIAS.map(c => [c.key, c.key === 'actividad']))
    );
    const mapViewRef = useRef(null);

    const fallbackLocation = { latitude: -38.552185, longitude: -58.736214 };

    // ─── 1. Obtener GPS ────────────────────────────────────────────────────────
    useEffect(() => {
        (async () => {
            let { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== 'granted') {
                setErrorMsg('Permisos de ubicación denegados. Mostrando Necochea.');
                setLocation(fallbackLocation);
                setLoadingLocation(false);
                return;
            }
            try {
                let pos = await Location.getCurrentPositionAsync({});
                setLocation({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
            } catch {
                setLocation(fallbackLocation);
            } finally {
                setLoadingLocation(false);
            }
        })();
    }, []);

    // ─── 2. Fetchear lugares de la API ─────────────────────────────────────────
    useEffect(() => {
        const fetchTodos = async () => {
            try {
                const resultados = await Promise.allSettled(
                    CATEGORIAS.map(cat =>
                        fetch(`${API_URL}/${cat.ruta}`)
                            .then(r => r.json())
                            .then(data => {
                                const items = Array.isArray(data) ? data : (data.data ?? []);
                                return items.map(item => ({
                                    ...item,
                                    _categoria: cat.key,
                                    _color: cat.color,
                                    _emoji: cat.emoji,
                                    _label: cat.label,
                                }));
                            })
                    )
                );
                const todos = resultados
                    .filter(r => r.status === 'fulfilled')
                    .flatMap(r => r.value)
                    .filter(l => l.latitud != null && l.longitud != null);
                setLugares(todos);
            } catch (err) {
                console.warn('Error cargando lugares:', err);
            } finally {
                setLoadingPlaces(false);
            }
        };
        fetchTodos();
    }, []);

    const isLoading = loadingLocation || loadingPlaces;

    if (isLoading) {
        return (
            <View style={styles.centerContainer}>
                <ActivityIndicator size="large" color="#2C1B4D" />
                <Text style={styles.loadingText}>
                    {loadingLocation ? 'Obteniendo GPS...' : 'Cargando lugares...'}
                </Text>
            </View>
        );
    }

    // ─── 3. Filtrar por categoría activa ───────────────────────────────────────
    const lugaresFiltrados = lugares.filter(l => {
        return filtros[l._categoria];
    });

    /**
     * Construcción dinámica de los scripts de Leaflet.
     * Convierte los lugares filtrados en cadenas JS para inyectar marcadores en el HTML.
     */
    const markersJS = lugaresFiltrados.map(l => {
        const id = l.id; // ID único del elemento para saber a cuál navegar
        const nombre = (l.nombre || 'Sin nombre').replace(/'/g, "\\'").replace(/"/g, '&quot;');
        const direccion = (l.direccion || '').replace(/'/g, "\\'");
        const emoji = l._emoji;
        const color = l._color;
        const lat = parseFloat(l.latitud);
        const lng = parseFloat(l.longitud);
        const categoriaRuta = l._categoria; // 'alojamientos', 'gastronomicos', etc.

        return `
            (function(){
                var icon = L.divIcon({
                    className: '',
                    html: '<div style="background:${color};width:34px;height:34px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;"><span style="transform:rotate(45deg);font-size:15px;display:block;text-align:center;line-height:28px;">${emoji}</span></div>',
                    iconSize: [34,34],
                    iconAnchor: [17,34],
                    popupAnchor: [0,-36]
                });
                
                // Agregamos un contenedor interactivo con estilo de link y un onclick nativo del WebView
                var popupContent = '<div onclick="enviarNavegacion(\\'${categoriaRuta}\\', ${id})" style="font-family:sans-serif;min-width:150px;cursor:pointer;">' +
                    '<b style="color:${color};font-size:14px;text-decoration:underline;">${nombre} ➔</b><br>' +
                    '<span style="font-size:12px;color:#555;">${direccion}</span><br>' +
                    '<span style="font-size:11px;background:${color};color:white;padding:2px 6px;border-radius:10px;display:inline-block;margin-top:4px;">${emoji} ${l._label}</span>' +
                '</div>';

                var marker = L.marker([${lat}, ${lng}], {icon: icon})
                    .bindPopup(popupContent);
                clusterGroups['${categoriaRuta}'].addLayer(marker);
            })();
        `;
    }).join('\n');

    const clusterGroupsJS = CATEGORIAS.map(cat => `
            clusterGroups['${cat.key}'] = L.markerClusterGroup({
                // El radio crece al alejar el mapa y se reduce gradualmente al acercarlo.
                maxClusterRadius: function(zoom) {
                    return Math.max(24, Math.min(120, 190 - (zoom * 10)));
                },
                disableClusteringAtZoom: 18,
                showCoverageOnHover: false,
                iconCreateFunction: function(cluster) {
                    return L.divIcon({
                        className: '',
                        html: '<div style="background:${cat.color};width:42px;height:42px;border-radius:50%;border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;position:relative;"><span style="font-size:16px;">${cat.emoji}</span><b style="position:absolute;right:-7px;top:-7px;background:#2C1B4D;color:white;border-radius:12px;min-width:20px;height:20px;padding:0 3px;display:flex;align-items:center;justify-content:center;font:700 11px sans-serif;">' + cluster.getChildCount() + '</b></div>',
                        iconSize: [42, 42]
                    });
                }
            });
        `).join('\n');

    const mapView = mapViewRef.current || {
        latitude: location.latitude,
        longitude: location.longitude,
        zoom: 14,
    };

    const mapHtml  = `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
        <script src="https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js"></script>
        <style>
            body { margin: 0; padding: 0; background: #FAFAFD; }
            #map { height: 100vh; width: 100vw; }
            .pulse-ring {
                border: 4px solid #D32F2F;
                border-radius: 50%;
                animation: pulse 1.8s ease-out infinite;
                position: absolute;
                top: -8px; left: -8px;
                width: 36px; height: 36px;
                opacity: 0;
            }
            @keyframes pulse {
                0%   { transform: scale(0.5); opacity: 0.8; }
                100% { transform: scale(2.0); opacity: 0; }
            }
            .my-dot { position: relative; width: 20px; height: 20px; }
            .my-dot-inner {
                background: #D32F2F;
                width: 20px; height: 20px;
                border-radius: 50%;
                border: 3px solid white;
                box-shadow: 0 2px 8px rgba(0,0,0,0.4);
            }
        </style>
    </head>
    <body>
        <div id="map"></div>
        <script>
            // FUNCIÓN NUEVA: Envía los datos del click a React Native
            function enviarNavegacion(categoria, id) {
                var payload = JSON.stringify({
                    type: 'NAVIGATE_TO_DETAIL',
                    categoria: categoria,
                    id: id
                });
                if (window.ReactNativeWebView) {
                    window.ReactNativeWebView.postMessage(payload);
                }
            }

            // Inicialización del mapa...
            var map = L.map('map', { zoomControl: true }).setView([${mapView.latitude}, ${mapView.longitude}], ${mapView.zoom});

            map.on('moveend', function() {
                var center = map.getCenter();
                if (window.ReactNativeWebView) {
                    window.ReactNativeWebView.postMessage(JSON.stringify({
                        type: 'MAP_VIEW_CHANGED',
                        latitude: center.lat,
                        longitude: center.lng,
                        zoom: map.getZoom()
                    }));
                }
            });

           
 L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri'
}).addTo(map);

            // Cada categorÃ­a tiene su propio grupo para no mezclar tipos de recursos.
            var clusterGroups = {};
            ${clusterGroupsJS}

            // Pin del usuario con animación de pulso
            var userIcon = L.divIcon({
                className: '',
                html: '<div class="my-dot"><div class="pulse-ring"></div><div class="my-dot-inner"></div></div>',
                iconSize: [20, 20],
                iconAnchor: [10, 10],
                popupAnchor: [0, -14]
            });
            L.marker([${location.latitude}, ${location.longitude}], { icon: userIcon, zIndexOffset: 1000 })
                .addTo(map);

            // Pins de lugares cercanos
            ${markersJS}
            Object.keys(clusterGroups).forEach(function(key) {
                clusterGroups[key].addTo(map);
            });
        </script>
    </body>
    </html>
    `;

    const totalCercanos = lugaresFiltrados.length;

    return (
        <View style={styles.container}>
            {/* Mapa */}
            <WebView
                originWhitelist={['*']}
                source={{ html: mapHtml, baseUrl: 'https://openstreetmap.org' }}
                userAgent="TurismoAppNecochea/1.0 (Mobile WebView)"
                style={styles.map}
                bounces={false}
                scrollEnabled={false}
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}

                // PROP NUEVA: Escucha los clicks del mapa
                onMessage={(event) => {
                    try {
                        const data = JSON.parse(event.nativeEvent.data);

                        if (data.type === 'NAVIGATE_TO_DETAIL') {
                            router.push(`/${data.categoria}/${data.id}`);
                        }
                        if (data.type === 'MAP_VIEW_CHANGED') {
                            mapViewRef.current = {
                                latitude: data.latitude,
                                longitude: data.longitude,
                                zoom: data.zoom,
                            };
                        }
                    } catch (error) {
                        console.warn("Error leyendo mensaje del WebView:", error);
                    }
                }}
            />

            {/* Badge de resultados */}
            <View style={styles.badgeBox}>
                <Text style={styles.badgeText}>
                    📍 {totalCercanos} lugar{totalCercanos !== 1 ? 'es' : ''}
                </Text>
            </View>

            {/* Filtros de categoría */}
            <View style={styles.filtersWrap}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtersScroll}>
                    {CATEGORIAS.map(cat => {
                        const activo = filtros[cat.key];
                        return (
                            <TouchableOpacity
                                key={cat.key}
                                style={[styles.filterChip, activo ? { backgroundColor: cat.color, borderColor: cat.color } : styles.filterChipOff]}
                                onPress={() => setFiltros(f => ({ ...f, [cat.key]: !f[cat.key] }))}
                                activeOpacity={0.75}
                            >
                                <Text style={styles.filterEmoji}>{cat.emoji}</Text>
                                <Text style={[styles.filterLabel, activo ? styles.filterLabelOn : styles.filterLabelOff]}>
                                    {cat.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </View>

            {/* Banner de error GPS */}
            {errorMsg && (
                <View style={styles.errorBox}>
                    <Text style={styles.errorText}>{errorMsg}</Text>
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#FAFAFD' },
    centerContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#FAFAFD',
    },
    loadingText: {
        marginTop: 12,
        fontSize: 16,
        color: '#2C1B4D',
        fontWeight: '600',
    },
    map: { flex: 1 },
    badgeBox: {
        position: 'absolute',
        top: 16,
        alignSelf: 'center',
        backgroundColor: 'rgba(44, 27, 77, 0.88)',
        paddingHorizontal: 16,
        paddingVertical: 7,
        borderRadius: 20,
        shadowColor: '#000',
        shadowOpacity: 0.2,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
        elevation: 5,
    },
    badgeText: {
        color: 'white',
        fontWeight: '700',
        fontSize: 13,
    },
    filtersWrap: {
        position: 'absolute',
        bottom: 16,
        left: 0,
        right: 0,
    },
    filtersScroll: {
        paddingHorizontal: 12,
        gap: 8,
        flexDirection: 'row',
    },
    filterChip: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 20,
        borderWidth: 2,
        backgroundColor: 'white',
        shadowColor: '#000',
        shadowOpacity: 0.12,
        shadowRadius: 4,
        elevation: 3,
        gap: 4,
    },
    filterChipOff: {
        borderColor: '#ddd',
        backgroundColor: 'white',
    },
    filterEmoji: { fontSize: 15 },
    filterLabel: { fontSize: 12, fontWeight: '700' },
    filterLabelOn: { color: 'white' },
    filterLabelOff: { color: '#888' },
    errorBox: {
        position: 'absolute',
        top: 60,
        alignSelf: 'center',
        backgroundColor: 'rgba(200, 50, 50, 0.85)',
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 16,
    },
    errorText: {
        color: 'white',
        fontSize: 12,
        fontWeight: '600',
    },
});
