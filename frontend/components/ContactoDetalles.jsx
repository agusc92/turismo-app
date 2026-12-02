/**
 * @fileoverview Componente de presentación para desplegar la sección de información de contacto.
 * Procesa cadenas formateadas de redes sociales (Facebook, Instagram, X) y evalúa
 * condicionalmente la presencia de teléfono/WhatsApp, correo electrónico y tienda online.
 * Se utiliza en el detalle de cada recurso (gastronomia, actividad, etc)
 * 
 * @module components/ContactoDetalles
 * @requires react-native.View
 * @requires react-native.Text
 * @requires react-native.StyleSheet
 * @requires @expo/vector-icons.Ionicons
 * @requires ../constants/Styles.Colors
 */

import { View, Text, StyleSheet, Linking } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "../constants/Styles";

export default function ContactoDetalles({ item }) {
    // Extracción y parseo de identificadores de redes sociales desde la cadena delimitada
    let fb = '', ig = '';
    if (item.redesSociales) {
        const redesList = item.redesSociales.split('|').map(r => r.trim());
        redesList.forEach(red => {
            if (red.toLowerCase().startsWith('fb:')) fb = red.slice(3).trim();
            if (red.toLowerCase().startsWith('ig:')) ig = red.slice(3).trim();
        });

        // La API tambien puede devolver una unica URL de red sin prefijo.
        if (redesList.length === 1 && /^https?:\/\//i.test(redesList[0])) {
            const red = redesList[0].toLowerCase();
            if (red.includes('instagram.com')) ig = redesList[0];
            else if (red.includes('facebook.com')) fb = redesList[0];
        }
    }

    const openLink = (url) => {
        if (url) Linking.openURL(url).catch(() => {});
    };

    const socialUrl = (value, network) => {
        if (!value) return null;
        return /^https?:\/\//i.test(value)
            ? value
            : `https://${network}.com/${value.replace(/^@/, '')}`;
    };

    const phone = item.telefono ? String(item.telefono) : '';
    const phoneUrl = phone
        ? (/^https?:\/\//i.test(phone) ? phone : `https://wa.me/${phone.replace(/\D/g, '')}`)
        : null;
    const mail = item.mail ? String(item.mail).trim() : '';
    const store = item.tiendaOnline ? String(item.tiendaOnline).trim() : '';
    const storeUrl = store && (/^https?:\/\//i.test(store) ? store : `https://${store}`);

    //Rendering condicional de los canales de contacto disponibles
    return (
        <>
            <View style={styles.section}>
                <Text style={styles.sectionTitle}>Contacto</Text>

                {phone ? (
                    <View style={styles.contactRow}>
                        <Ionicons name="logo-whatsapp" size={20} color={Colors.textColor} style={styles.contactIcon} />
                        <Text style={styles.contactText} onPress={() => openLink(phoneUrl)} accessibilityRole="link">{phone}</Text>
                    </View>
                ) : null}

                {ig ? (
                    <View style={styles.contactRow}>
                        <Ionicons name="logo-instagram" size={20} color={Colors.textColor} style={styles.contactIcon} />
                        <Text style={styles.contactText} onPress={() => openLink(socialUrl(ig, 'instagram'))} accessibilityRole="link">{ig} </Text>
                        <Ionicons name="open-outline" size={20} color={Colors.textColor} style={styles.contactIcon} />
                    </View>
                ) : null}

                {fb ? (
                    <View style={styles.contactRow}>
                        <Ionicons name="logo-facebook" size={20} color={Colors.textColor} style={styles.contactIcon} />
                        <Text style={styles.contactText} onPress={() => openLink(socialUrl(fb, 'facebook'))} accessibilityRole="link">{fb} </Text>
                        <Ionicons name="open-outline" size={20} color={Colors.textColor} style={styles.contactIcon} /> 
                    </View>
                ) : null}

                {mail ? (
                    <View style={styles.contactRow}>
                        <Ionicons name="mail-outline" size={20} color={Colors.textColor} style={styles.contactIcon} />
                        <Text style={styles.contactText} onPress={() => openLink(`mailto:${mail}`)} accessibilityRole="link">{mail}</Text>
                    </View>
                ) : null}

                {store ? (
                    <View style={styles.contactRow}>
                        <Ionicons name="globe-outline" size={20} color={Colors.textColor} style={styles.contactIcon} />
                        <Text style={styles.contactText} onPress={() => openLink(storeUrl)} accessibilityRole="link">
                            {store.replace(/^https?:\/\//i, '').trim()}
                        </Text>
                    </View>
                ) : null}
            </View>
        </>
    );
}

const styles = StyleSheet.create({
    section: {
        marginBottom: 32,
    },
    sectionTitle: {
        fontSize: 20,
        fontFamily: 'Gotham-Bold',
        color: '#31204D',
        marginBottom: 10,
    },
    contactRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 12,
    },
    contactIcon: {
        marginRight: 12,
    },
    contactText: {
        fontSize: 15,
        color: '#4B465C',
        fontFamily: 'Gotham-Medium',
    }
});
