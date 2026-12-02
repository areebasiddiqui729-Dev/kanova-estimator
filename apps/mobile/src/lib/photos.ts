import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export interface Photo {
  uri: string;
  base64: string;
}

/** Longest edge sent for estimating — matches the server; bigger costs more without adding detail. */
const MAX_EDGE_PX = 1568;

async function prepare(asset: ImagePicker.ImagePickerAsset): Promise<Photo> {
  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > MAX_EDGE_PX) {
    context.resize(asset.width >= asset.height ? { width: MAX_EDGE_PX, height: null } : { width: null, height: MAX_EDGE_PX });
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  if (!saved.base64) throw new Error('Could not read the photo');
  return { uri: saved.uri, base64: saved.base64 };
}

/** Returns null if the user cancels. */
export async function takePhoto(): Promise<Photo | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error('Camera permission is needed to take photos.');
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 0.8 });
  if (result.canceled) return null;
  return prepare(result.assets[0]!);
}

export async function pickPhotos(limit: number): Promise<Photo[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: 'images',
    allowsMultipleSelection: true,
    selectionLimit: limit,
    quality: 0.8,
  });
  if (result.canceled) return [];
  return Promise.all(result.assets.map(prepare));
}
