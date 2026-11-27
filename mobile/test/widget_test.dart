import 'package:flutter_test/flutter_test.dart';
import 'package:lost_found/screens/auth_screens.dart';

void main() {
  test('normalizes Libyan phone numbers to E.164', () {
    expect(normalizePhone('091 234 5678'), '+218912345678');
    expect(normalizePhone('0912345678'), '+218912345678');
    expect(normalizePhone('00218912345678'), '+218912345678');
    expect(normalizePhone('+218 91-234-5678'), '+218912345678');
  });
}
