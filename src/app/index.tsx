import { CameraView, type CameraType, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type ViewInstance,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

interface WeatherInfo {
  temperature: number;
  weatherLabel: string;
}

interface OpenMeteoResponse {
  current: {
    temperature_2m: number;
    weather_code: number;
  };
}

interface CameraMetadata {
  locationText: string;
  coordsText: string;
  weather: WeatherInfo | null;
  latitude: number | null;
  longitude: number | null;
  fetchedAt: number;
}

interface ImageDimensions {
  width: number;
  height: number;
}

const EMPTY_METADATA: CameraMetadata = {
  locationText: 'Lokasi Terdeteksi',
  coordsText: 'Koordinat belum tersedia',
  weather: null,
  latitude: null,
  longitude: null,
  fetchedAt: 0,
};

function mapWeatherCode(code: number): string {
  if (code === 0) return 'Cerah';
  if (code === 1 || code === 2) return 'Cerah Berawan';
  if (code === 3) return 'Berawan';
  if (code === 45 || code === 48) return 'Berkabut';
  if ([51, 53, 55, 56, 57].includes(code)) return 'Gerimis';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'Hujan';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Salju';
  if ([95, 96, 99].includes(code)) return 'Badai Petir';
  return 'Tidak Diketahui';
}

function isOpenMeteoResponse(data: unknown): data is OpenMeteoResponse {
  if (typeof data !== 'object' || data === null || !('current' in data)) {
    return false;
  }

  const current = data.current;
  return (
    typeof current === 'object' &&
    current !== null &&
    'temperature_2m' in current &&
    typeof current.temperature_2m === 'number' &&
    Number.isFinite(current.temperature_2m) &&
    'weather_code' in current &&
    typeof current.weather_code === 'number' &&
    Number.isInteger(current.weather_code)
  );
}

function formatDateTime(date: Date): string {
  const dateParts = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).formatToParts(date);
  const timeParts = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (parts: Intl.DateTimeFormatPart[], type: string) =>
    parts.find((item) => item.type === type)?.value ?? '';

  return `${part(dateParts, 'weekday')}, ${part(dateParts, 'day')} ${part(dateParts, 'month')} ${part(dateParts, 'year')}, ${part(timeParts, 'hour')}.${part(timeParts, 'minute')}.${part(timeParts, 'second')}`;
}

export default function HomeScreen() {
  const cameraRef = useRef<CameraView | null>(null);
  const stampedPhotoRef = useRef<ViewInstance | null>(null);
  const cameraPermissionPrompted = useRef(false);
  const takingPhotoRef = useRef(false);
  const savingPhotoRef = useRef(false);
  const metadataRequestRef = useRef<Promise<CameraMetadata | null> | null>(null);
  const metadataRef = useRef<CameraMetadata>(EMPTY_METADATA);

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [capturedAt, setCapturedAt] = useState<Date | null>(null);
  const [stampedMetadata, setStampedMetadata] = useState<CameraMetadata>(EMPTY_METADATA);
  const [locationText, setLocationText] = useState(EMPTY_METADATA.locationText);
  const [coordsText, setCoordsText] = useState(EMPTY_METADATA.coordsText);
  const [weather, setWeather] = useState<WeatherInfo | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [saving, setSaving] = useState(false);
  const [takingPhoto, setTakingPhoto] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [previewImageReady, setPreviewImageReady] = useState(false);
  const [photoDimensions, setPhotoDimensions] = useState<ImageDimensions | null>(null);
  const [previewAreaSize, setPreviewAreaSize] = useState<ImageDimensions>({ width: 0, height: 0 });
  const [facing, setFacing] = useState<CameraType>('back');
  const [now, setNow] = useState(new Date());

  const fetchLocationAndWeather = useCallback(
    async (allowPermissionPrompt = false): Promise<CameraMetadata | null> => {
      if (metadataRequestRef.current) {
        return metadataRequestRef.current;
      }

      const request = (async () => {
        setLoadingMeta(true);
        try {
          let permission = await Location.getForegroundPermissionsAsync();
          if (!permission.granted && allowPermissionPrompt && permission.canAskAgain) {
            permission = await Location.requestForegroundPermissionsAsync();
          }
          if (!permission.granted) {
            Alert.alert(
              'Izin lokasi diperlukan',
              permission.canAskAgain
                ? 'Izinkan akses lokasi untuk menampilkan alamat dan cuaca. Tekan Refresh Info untuk mencoba lagi.'
                : 'Izin lokasi tidak dapat diminta lagi. Aktifkan izin lokasi melalui pengaturan perangkat.'
            );
            return null;
          }

          const position = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          const { latitude, longitude } = position.coords;
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
            throw new Error('GPS mengembalikan koordinat yang tidak valid.');
          }
          const coords = `Lat ${latitude.toFixed(5)}, Lon ${longitude.toFixed(5)}`;
          let addressText = 'Lokasi Terdeteksi';

          try {
            const addresses = await Location.reverseGeocodeAsync({ latitude, longitude });
            const address = addresses[0];
            if (address) {
              const parts = [
                address.street,
                address.district,
                address.subregion,
                address.city,
                address.region,
              ].filter((value): value is string => Boolean(value?.trim()));
              const uniqueParts = [...new Set(parts)];
              if (uniqueParts.length > 0) {
                addressText = uniqueParts.join(', ');
              }
            }
          } catch {
            Alert.alert(
              'Nama lokasi tidak tersedia',
              'Koordinat GPS berhasil didapatkan, tetapi nama alamat tidak dapat dimuat.'
            );
          }

          let currentWeather: WeatherInfo | null = null;
          try {
            const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code&timezone=auto`;
            const response = await fetch(url);
            if (!response.ok) {
              throw new Error(`Layanan cuaca merespons dengan status ${response.status}.`);
            }

            const data: unknown = await response.json();
            if (!isOpenMeteoResponse(data)) {
              throw new Error('Data temperatur atau kondisi cuaca tidak tersedia.');
            }
            currentWeather = {
              temperature: data.current.temperature_2m,
              weatherLabel: mapWeatherCode(data.current.weather_code),
            };
          } catch (error) {
            Alert.alert(
              'Cuaca tidak tersedia',
              error instanceof Error
                ? error.message
                : 'Koneksi atau data cuaca Open-Meteo tidak dapat dimuat.'
            );
          }

          const nextMetadata: CameraMetadata = {
            locationText: addressText,
            coordsText: coords,
            weather: currentWeather,
            latitude,
            longitude,
            fetchedAt: Date.now(),
          };
          metadataRef.current = nextMetadata;
          setLocationText(nextMetadata.locationText);
          setCoordsText(nextMetadata.coordsText);
          setWeather(nextMetadata.weather);
          return nextMetadata;
        } catch (error) {
          Alert.alert(
            'Lokasi tidak tersedia',
            error instanceof Error
              ? error.message
              : 'GPS tidak dapat digunakan. Periksa layanan lokasi perangkat.'
          );
          return null;
        } finally {
          setLoadingMeta(false);
        }
      })();

      metadataRequestRef.current = request;
      try {
        return await request;
      } finally {
        metadataRequestRef.current = null;
      }
    },
    []
  );

  const promptForCameraPermission = useCallback(async () => {
    try {
      const permission = await requestCameraPermission();
      if (!permission.granted) {
        Alert.alert(
          'Izin kamera diperlukan',
          'Aplikasi memerlukan izin kamera untuk mengambil foto.'
        );
      }
    } catch (error) {
      Alert.alert(
        'Kamera tidak dapat dibuka',
        error instanceof Error ? error.message : 'Terjadi kesalahan saat meminta izin kamera.'
      );
    }
  }, [requestCameraPermission]);

  useEffect(() => {
    if (!cameraPermission || cameraPermission.granted || cameraPermissionPrompted.current) {
      return;
    }
    cameraPermissionPrompted.current = true;
    void promptForCameraPermission();
  }, [cameraPermission, promptForCameraPermission]);

  useEffect(() => {
    if (cameraPermission?.granted && metadataRef.current.fetchedAt === 0) {
      void fetchLocationAndWeather(true);
    }
  }, [cameraPermission?.granted, fetchLocationAndWeather]);

  useEffect(() => {
    if (photoUri) {
      return;
    }
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [photoUri]);

  const handleTakePhoto = async () => {
    if (!cameraRef.current || !cameraReady || takingPhotoRef.current) {
      return;
    }

    takingPhotoRef.current = true;
    setTakingPhoto(true);
    try {
      let metadata = metadataRef.current;
      const metadataRequest = metadataRequestRef.current;
      if (metadataRequest) {
        metadata = (await metadataRequest) ?? metadataRef.current;
      } else if (
        metadata.latitude === null ||
        Date.now() - metadata.fetchedAt > 5 * 60 * 1000
      ) {
        metadata = (await fetchLocationAndWeather()) ?? metadataRef.current;
      }

      const timestamp = new Date();
      const picture = await cameraRef.current.takePictureAsync({
        quality: 0.9,
        skipProcessing: false,
      });
      if (!picture?.uri) {
        throw new Error('Kamera tidak menghasilkan file foto.');
      }
      if (
        !Number.isFinite(picture.width) ||
        !Number.isFinite(picture.height) ||
        picture.width <= 0 ||
        picture.height <= 0
      ) {
        throw new Error('Ukuran foto yang dihasilkan kamera tidak valid.');
      }

      setStampedMetadata(metadata);
      setCapturedAt(timestamp);
      setPhotoDimensions({ width: picture.width, height: picture.height });
      setPreviewImageReady(false);
      setPhotoUri(picture.uri);
    } catch (error) {
      Alert.alert(
        'Foto gagal diambil',
        error instanceof Error ? error.message : 'Terjadi kesalahan saat mengambil foto.'
      );
    } finally {
      takingPhotoRef.current = false;
      setTakingPhoto(false);
    }
  };

  const handleSaveStampedPhoto = async () => {
    if (savingPhotoRef.current) {
      return;
    }
    if (
      !photoUri ||
      !capturedAt ||
      !photoDimensions ||
      !stampedPhotoRef.current ||
      !previewCanSave
    ) {
      Alert.alert('Foto belum siap', 'Tunggu sampai preview foto selesai dimuat, lalu coba lagi.');
      return;
    }
    if (Platform.OS === 'web') {
      Alert.alert('Tidak didukung', 'Penyimpanan ke galeri tersedia pada perangkat iOS dan Android.');
      return;
    }

    savingPhotoRef.current = true;
    setSaving(true);
    try {
      let stampedUri: string;
      try {
        stampedUri = await captureRef(stampedPhotoRef.current, {
          format: 'jpg',
          quality: 0.92,
        });
        if (!stampedUri) {
          throw new Error('View foto ber-watermark tidak menghasilkan file.');
        }
      } catch (error) {
        Alert.alert(
          'Gagal menyiapkan foto',
          error instanceof Error ? error.message : 'Foto ber-watermark tidak dapat ditangkap.'
        );
        return;
      }

      let directSaveError = 'Izin galeri tidak diberikan.';
      try {
        let permission = await MediaLibrary.getPermissionsAsync(true, ['photo']);
        if (!permission.granted) {
          permission = await MediaLibrary.requestPermissionsAsync(true, ['photo']);
        }
        if (permission.granted) {
          await MediaLibrary.saveToLibraryAsync(stampedUri);
          Alert.alert('Berhasil disimpan', 'Foto dengan watermark telah tersimpan ke galeri.');
          return;
        }
      } catch (error) {
        directSaveError =
          error instanceof Error ? error.message : 'Penyimpanan langsung ke galeri gagal.';
      }

      try {
        if (!(await Sharing.isAvailableAsync())) {
          throw new Error('Menu berbagi tidak tersedia pada perangkat ini.');
        }
        await Sharing.shareAsync(stampedUri, {
          mimeType: 'image/jpeg',
          dialogTitle: 'Simpan foto ber-watermark',
        });
      } catch (error) {
        const shareError =
          error instanceof Error ? error.message : 'Menu berbagi tidak dapat dibuka.';
        Alert.alert(
          'Gagal menyimpan foto',
          `Simpan langsung gagal: ${directSaveError}\nBerbagi juga gagal: ${shareError}`
        );
      }
    } finally {
      savingPhotoRef.current = false;
      setSaving(false);
    }
  };

  const handleRetake = () => {
    setPhotoUri(null);
    setCapturedAt(null);
    setPhotoDimensions(null);
    setPreviewImageReady(false);
    setCameraReady(false);
  };

  const photoAspectRatio =
    photoDimensions && photoDimensions.height > 0
      ? photoDimensions.width / photoDimensions.height
      : 3 / 4;
  const previewFrameWidth =
    previewAreaSize.width > 0 && previewAreaSize.height > 0
      ? Math.min(previewAreaSize.width, previewAreaSize.height * photoAspectRatio)
      : 0;
  const previewFrameHeight =
    previewFrameWidth > 0 ? previewFrameWidth / photoAspectRatio : 0;
  const previewCanSave =
    previewImageReady && previewFrameWidth > 0 && previewFrameHeight > 0;

  const weatherLabel = weather
    ? `${weather.temperature.toFixed(1)}°C  ·  ${weather.weatherLabel}`
    : 'Cuaca tidak tersedia';
  const stampedWeatherLabel = stampedMetadata.weather
    ? `${stampedMetadata.weather.temperature.toFixed(1)}°C  ·  ${stampedMetadata.weather.weatherLabel}`
    : 'Temperatur dan cuaca tidak tersedia';

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <StatusBar style="light" />
      {photoUri && capturedAt ? (
        <View style={styles.previewScreen}>
          <View style={styles.header}>
            <View>
              <Text style={styles.eyebrow}>HASIL FOTO</Text>
              <Text style={styles.title}>Periksa watermark</Text>
            </View>
            <View style={styles.previewBadge}>
              <View style={styles.badgeDot} />
              <Text style={styles.previewBadgeText}>SIAP DISIMPAN</Text>
            </View>
          </View>

          <View
            style={styles.previewImageArea}
            onLayout={({ nativeEvent }) => {
              const { width, height } = nativeEvent.layout;
              setPreviewAreaSize((current) =>
                current.width === width && current.height === height
                  ? current
                  : { width, height }
              );
            }}>
            <View
              ref={stampedPhotoRef}
              collapsable={false}
              style={[
                styles.stampedFrame,
                previewFrameWidth > 0
                  ? { width: previewFrameWidth, height: previewFrameHeight }
                  : { width: '100%', aspectRatio: photoAspectRatio },
              ]}>
              <Image
                source={{ uri: photoUri }}
                style={styles.previewImage}
                resizeMode="cover"
                onLoad={() => setPreviewImageReady(true)}
                onError={() => {
                  setPreviewImageReady(false);
                  Alert.alert('Preview gagal dimuat', 'Foto tidak dapat ditampilkan.');
                }}
              />
              <View style={styles.stampCard}>
                <View style={styles.stampTopLine}>
                  <View style={styles.stampAccent} />
                  <Text style={styles.stampDate}>{formatDateTime(capturedAt)}</Text>
                </View>
                <Text style={styles.stampLocation} numberOfLines={2}>
                  {stampedMetadata.locationText}
                </Text>
                <Text style={styles.stampCoordinates}>{stampedMetadata.coordsText}</Text>
                <View style={styles.stampWeatherRow}>
                  <Text style={styles.stampWeatherIcon}>☁</Text>
                  <Text style={styles.stampWeather}>{stampedWeatherLabel}</Text>
                </View>
              </View>
            </View>
          </View>

          {!previewCanSave && (
            <View style={styles.previewLoading}>
              <ActivityIndicator color={COLORS.accent} />
              <Text style={styles.secondaryText}>Menyiapkan foto...</Text>
            </View>
          )}

          <View style={styles.previewActions}>
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [styles.retakeButton, pressed && styles.pressed]}
              onPress={handleRetake}>
              <Text style={styles.retakeButtonText}>Ulangi</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={saving || !previewCanSave}
              style={({ pressed }) => [
                styles.saveButton,
                (pressed || saving || !previewCanSave) && styles.buttonDimmed,
              ]}
              onPress={handleSaveStampedPhoto}>
              {saving ? (
                <ActivityIndicator color={COLORS.text} />
              ) : (
                <Text style={styles.saveButtonText}>Simpan / Bagikan</Text>
              )}
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.cameraScreen}>
          <View style={styles.header}>
            <View>
              <Text style={styles.eyebrow}>CAMERA TIMESTAMP</Text>
              <Text style={styles.title}>Weather & Location</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh informasi lokasi dan cuaca"
              disabled={loadingMeta}
              style={({ pressed }) => [
                styles.refreshButton,
                (pressed || loadingMeta) && styles.buttonDimmed,
              ]}
              onPress={() => void fetchLocationAndWeather(true)}>
              {loadingMeta ? (
                <ActivityIndicator color={COLORS.accent} size="small" />
              ) : (
                <Text style={styles.refreshIcon}>↻</Text>
              )}
            </Pressable>
          </View>

          <View style={styles.cameraStage}>
            {cameraPermission?.granted ? (
              <>
                <CameraView
                  ref={cameraRef}
                  style={styles.cameraPreview}
                  facing={facing}
                  onCameraReady={() => setCameraReady(true)}
                  onMountError={(event) => {
                    setCameraReady(false);
                    Alert.alert('Kamera tidak dapat dibuka', event.message);
                  }}
                />
                <View pointerEvents="box-none" style={styles.cameraOverlay}>
                  <View style={styles.liveBadge}>
                    <View style={styles.liveDot} />
                    <Text style={styles.liveBadgeText}>LIVE</Text>
                    <Text style={styles.liveDivider}>·</Text>
                    <Text style={styles.liveDate}>{formatDateTime(now)}</Text>
                  </View>

                  <View style={styles.cameraInfoCard}>
                    <View style={styles.locationRow}>
                      <View style={styles.locationIcon}>
                        <Text style={styles.locationIconText}>⌖</Text>
                      </View>
                      <View style={styles.locationDetails}>
                        <Text style={styles.locationName} numberOfLines={1}>
                          {locationText}
                        </Text>
                        <Text style={styles.coordinates}>{coordsText}</Text>
                      </View>
                    </View>
                    <View style={styles.infoDivider} />
                    <View style={styles.weatherRow}>
                      <Text style={styles.weatherIcon}>☁</Text>
                      <Text style={styles.weatherText} numberOfLines={1}>
                        {weatherLabel}
                      </Text>
                      <Text style={styles.infoUpdated}>
                        {loadingMeta ? 'Memperbarui' : 'Info terkini'}
                      </Text>
                    </View>
                  </View>
                </View>
              </>
            ) : cameraPermission ? (
              <View style={styles.permissionCard}>
                <Text style={styles.permissionIcon}>◉</Text>
                <Text style={styles.permissionTitle}>Akses kamera diperlukan</Text>
                <Text style={styles.permissionDescription}>
                  Izinkan aplikasi mengakses kamera untuk mengambil foto.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.permissionButton, pressed && styles.pressed]}
                  onPress={() => void promptForCameraPermission()}>
                  <Text style={styles.saveButtonText}>Izinkan Kamera</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.permissionCard}>
                <ActivityIndicator color={COLORS.accent} size="large" />
                <Text style={styles.secondaryText}>Memeriksa izin kamera...</Text>
              </View>
            )}
          </View>

          <View style={styles.cameraControls}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Ganti ke kamera ${facing === 'back' ? 'depan' : 'belakang'}`}
              disabled={!cameraPermission?.granted}
              style={({ pressed }) => [
                styles.flipButton,
                (pressed || !cameraPermission?.granted) && styles.buttonDimmed,
              ]}
              onPress={() => {
                setCameraReady(false);
                setFacing((current) => (current === 'back' ? 'front' : 'back'));
              }}>
              <Text style={styles.flipIcon}>⇄</Text>
              <Text style={styles.flipText}>
                {facing === 'back' ? 'Depan' : 'Belakang'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ambil foto"
              disabled={!cameraPermission?.granted || !cameraReady || takingPhoto}
              style={({ pressed }) => [
                styles.shutterOuter,
                (pressed || !cameraReady || takingPhoto) && styles.buttonDimmed,
              ]}
              onPress={() => void handleTakePhoto()}>
              {takingPhoto ? (
                <ActivityIndicator color={COLORS.text} />
              ) : (
                <View style={styles.shutterInner} />
              )}
            </Pressable>
            <View style={styles.captureHint}>
              <Text style={styles.captureHintText}>
                {cameraReady ? 'AMBIL FOTO' : 'SIAPKAN KAMERA'}
              </Text>
              <Text style={styles.captureHintSubtext}>Watermark otomatis</Text>
            </View>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const COLORS = {
  background: '#000000',
  card: 'rgba(15, 23, 42, 0.78)',
  text: '#f8fafc',
  secondary: '#94a3b8',
  accent: '#38bdf8',
  save: '#0284c7',
  retake: '#334155',
  border: 'rgba(148, 163, 184, 0.2)',
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  cameraScreen: {
    flex: 1,
    paddingHorizontal: 18,
    paddingBottom: 8,
  },
  previewScreen: {
    flex: 1,
    paddingHorizontal: 18,
    paddingBottom: 12,
  },
  header: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
  },
  eyebrow: {
    color: COLORS.accent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
    marginBottom: 4,
  },
  title: {
    color: COLORS.text,
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  refreshButton: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshIcon: {
    color: COLORS.accent,
    fontSize: 28,
    lineHeight: 32,
  },
  cameraStage: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: 26,
    backgroundColor: '#0f172a',
  },
  cameraPreview: {
    ...StyleSheet.absoluteFill,
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'space-between',
    padding: 14,
  },
  liveBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '100%',
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(248, 250, 252, 0.15)',
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#f87171',
    marginRight: 7,
  },
  liveBadgeText: {
    color: COLORS.text,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  liveDivider: {
    color: COLORS.secondary,
    marginHorizontal: 7,
  },
  liveDate: {
    color: COLORS.text,
    fontSize: 10,
    fontWeight: '600',
    flexShrink: 1,
  },
  cameraInfoCard: {
    borderRadius: 19,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: 'rgba(248, 250, 252, 0.14)',
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  locationIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  locationIconText: {
    color: COLORS.accent,
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '700',
  },
  locationDetails: {
    flex: 1,
  },
  locationName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  coordinates: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 3,
  },
  infoDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 11,
  },
  weatherRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  weatherIcon: {
    color: COLORS.accent,
    fontSize: 19,
    marginRight: 8,
  },
  weatherText: {
    flex: 1,
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  infoUpdated: {
    color: COLORS.secondary,
    fontSize: 9,
    marginLeft: 8,
  },
  cameraControls: {
    minHeight: 104,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  flipButton: {
    width: 76,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  flipIcon: {
    color: COLORS.text,
    fontSize: 23,
  },
  flipText: {
    color: COLORS.secondary,
    fontSize: 10,
    fontWeight: '600',
  },
  shutterOuter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3,
    borderColor: COLORS.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 30,
    backgroundColor: COLORS.text,
  },
  captureHint: {
    width: 94,
    alignItems: 'flex-end',
  },
  captureHintText: {
    color: COLORS.text,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  captureHintSubtext: {
    color: COLORS.secondary,
    fontSize: 9,
    marginTop: 4,
  },
  permissionCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  permissionIcon: {
    color: COLORS.accent,
    fontSize: 44,
    marginBottom: 10,
  },
  permissionTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  permissionDescription: {
    color: COLORS.secondary,
    textAlign: 'center',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
    marginBottom: 18,
  },
  permissionButton: {
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: COLORS.save,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  stampedFrame: {
    overflow: 'hidden',
    borderRadius: 22,
    backgroundColor: '#0f172a',
    justifyContent: 'flex-end',
  },
  previewImageArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 0,
  },
  previewImage: {
    ...StyleSheet.absoluteFill,
  },
  stampCard: {
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderColor: 'rgba(248, 250, 252, 0.16)',
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  stampTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 9,
  },
  stampAccent: {
    width: 3,
    height: 14,
    borderRadius: 2,
    backgroundColor: COLORS.accent,
    marginRight: 8,
  },
  stampDate: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  stampLocation: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 4,
  },
  stampCoordinates: {
    color: '#cbd5e1',
    fontSize: 10,
  },
  stampWeatherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  stampWeatherIcon: {
    color: COLORS.accent,
    fontSize: 16,
    marginRight: 7,
  },
  stampWeather: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '700',
  },
  previewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.accent,
    marginRight: 6,
  },
  previewBadgeText: {
    color: COLORS.accent,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  previewLoading: {
    position: 'absolute',
    top: '48%',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 8,
  },
  secondaryText: {
    color: COLORS.secondary,
    fontSize: 12,
    marginTop: 8,
  },
  previewActions: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 14,
  },
  retakeButton: {
    flex: 0.8,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: COLORS.retake,
  },
  retakeButtonText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
  },
  saveButton: {
    flex: 1.4,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: COLORS.save,
  },
  saveButtonText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
  },
  buttonDimmed: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.8,
  },
});
