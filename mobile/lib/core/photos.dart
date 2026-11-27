import 'dart:typed_data';

import 'package:flutter_image_compress/flutter_image_compress.dart';
import 'package:image_picker/image_picker.dart';

/// Picks a photo and compresses it to a small JPEG suitable for weak connections
/// (max 1280 px, quality 70 — typically 100–250 KB).
class PhotoHelper {
  static final _picker = ImagePicker();

  static Future<Uint8List?> pick(ImageSource source) async {
    final file = await _picker.pickImage(source: source, maxWidth: 2048, maxHeight: 2048);
    if (file == null) return null;
    final compressed = await FlutterImageCompress.compressWithFile(
      file.path,
      minWidth: 1280,
      minHeight: 1280,
      quality: 70,
      format: CompressFormat.jpeg,
    );
    return compressed ?? await file.readAsBytes();
  }
}
