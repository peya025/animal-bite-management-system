class PsgcLocation {
  final String code;
  final String name;

  const PsgcLocation({required this.code, required this.name});

  factory PsgcLocation.fromJson(Map<String, dynamic> json) {
    return PsgcLocation(
      code: (json['code'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
    );
  }
}

class ClinicLocationContext {
  const ClinicLocationContext({
    required this.clinicId,
    required this.clinicName,
    this.province,
    this.provinceCode,
    this.municipality,
  });

  final int clinicId;
  final String clinicName;
  final String? province;
  final String? provinceCode;
  final String? municipality;

  factory ClinicLocationContext.fromJson(Map<String, dynamic> json) {
    return ClinicLocationContext(
      clinicId: (json['clinic_id'] ?? 0) as int,
      clinicName: (json['clinic_name'] ?? '').toString(),
      province: json['province'] as String?,
      provinceCode: json['province_code'] as String?,
      municipality: json['municipality'] as String?,
    );
  }
}

class PsgcService {
  static const List<PsgcLocation> fallbackProvinces = [
    PsgcLocation(code: '140100000', name: 'Abra'),
    PsgcLocation(code: '160200000', name: 'Agusan Del Norte'),
    PsgcLocation(code: '160300000', name: 'Agusan Del Sur'),
    PsgcLocation(code: '060400000', name: 'Aklan'),
    PsgcLocation(code: '050500000', name: 'Albay'),
    PsgcLocation(code: '060600000', name: 'Antique'),
    PsgcLocation(code: '148100000', name: 'Apayao'),
    PsgcLocation(code: '037700000', name: 'Aurora'),
    PsgcLocation(code: '150700000', name: 'Basilan'),
    PsgcLocation(code: '030800000', name: 'Bataan'),
    PsgcLocation(code: '020900000', name: 'Batanes'),
    PsgcLocation(code: '041000000', name: 'Batangas'),
    PsgcLocation(code: '141100000', name: 'Benguet'),
    PsgcLocation(code: '087800000', name: 'Biliran'),
    PsgcLocation(code: '071200000', name: 'Bohol'),
    PsgcLocation(code: '101300000', name: 'Bukidnon'),
    PsgcLocation(code: '031400000', name: 'Bulacan'),
    PsgcLocation(code: '021500000', name: 'Cagayan'),
    PsgcLocation(code: '051600000', name: 'Camarines Norte'),
    PsgcLocation(code: '051700000', name: 'Camarines Sur'),
    PsgcLocation(code: '101800000', name: 'Camiguin'),
    PsgcLocation(code: '061900000', name: 'Capiz'),
    PsgcLocation(code: '052000000', name: 'Catanduanes'),
    PsgcLocation(code: '042100000', name: 'Cavite'),
    PsgcLocation(code: '072200000', name: 'Cebu'),
    PsgcLocation(code: '124700000', name: 'Cotabato'),
    PsgcLocation(code: '118200000', name: 'Davao De Oro'),
    PsgcLocation(code: '112300000', name: 'Davao Del Norte'),
    PsgcLocation(code: '112400000', name: 'Davao Del Sur'),
    PsgcLocation(code: '118600000', name: 'Davao Occidental'),
    PsgcLocation(code: '112500000', name: 'Davao Oriental'),
    PsgcLocation(code: '168500000', name: 'Dinagat Islands'),
    PsgcLocation(code: '082600000', name: 'Eastern Samar'),
    PsgcLocation(code: '067900000', name: 'Guimaras'),
    PsgcLocation(code: '142700000', name: 'Ifugao'),
    PsgcLocation(code: '012800000', name: 'Ilocos Norte'),
    PsgcLocation(code: '012900000', name: 'Ilocos Sur'),
    PsgcLocation(code: '063000000', name: 'Iloilo'),
    PsgcLocation(code: '023100000', name: 'Isabela'),
    PsgcLocation(code: '143200000', name: 'Kalinga'),
    PsgcLocation(code: '013300000', name: 'La Union'),
    PsgcLocation(code: '043400000', name: 'Laguna'),
    PsgcLocation(code: '103500000', name: 'Lanao Del Norte'),
    PsgcLocation(code: '153600000', name: 'Lanao Del Sur'),
    PsgcLocation(code: '083700000', name: 'Leyte'),
    PsgcLocation(code: '153800000', name: 'Maguindanao'),
    PsgcLocation(code: '174000000', name: 'Marinduque'),
    PsgcLocation(code: '054100000', name: 'Masbate'),
    PsgcLocation(code: '104200000', name: 'Misamis Occidental'),
    PsgcLocation(code: '104300000', name: 'Misamis Oriental'),
    PsgcLocation(code: '144400000', name: 'Mountain Province'),
    PsgcLocation(code: '064500000', name: 'Negros Occidental'),
    PsgcLocation(code: '074600000', name: 'Negros Oriental'),
    PsgcLocation(code: '084800000', name: 'Northern Samar'),
    PsgcLocation(code: '034900000', name: 'Nueva Ecija'),
    PsgcLocation(code: '025000000', name: 'Nueva Vizcaya'),
    PsgcLocation(code: '175100000', name: 'Occidental Mindoro'),
    PsgcLocation(code: '175200000', name: 'Oriental Mindoro'),
    PsgcLocation(code: '175300000', name: 'Palawan'),
    PsgcLocation(code: '035400000', name: 'Pampanga'),
    PsgcLocation(code: '015500000', name: 'Pangasinan'),
    PsgcLocation(code: '045600000', name: 'Quezon'),
    PsgcLocation(code: '025700000', name: 'Quirino'),
    PsgcLocation(code: '045800000', name: 'Rizal'),
    PsgcLocation(code: '175900000', name: 'Romblon'),
    PsgcLocation(code: '086000000', name: 'Samar'),
    PsgcLocation(code: '128000000', name: 'Sarangani'),
    PsgcLocation(code: '076100000', name: 'Siquijor'),
    PsgcLocation(code: '056200000', name: 'Sorsogon'),
    PsgcLocation(code: '126300000', name: 'South Cotabato'),
    PsgcLocation(code: '086400000', name: 'Southern Leyte'),
    PsgcLocation(code: '126500000', name: 'Sultan Kudarat'),
    PsgcLocation(code: '156600000', name: 'Sulu'),
    PsgcLocation(code: '166700000', name: 'Surigao Del Norte'),
    PsgcLocation(code: '166800000', name: 'Surigao Del Sur'),
    PsgcLocation(code: '036900000', name: 'Tarlac'),
    PsgcLocation(code: '157000000', name: 'Tawi-Tawi'),
    PsgcLocation(code: '037100000', name: 'Zambales'),
    PsgcLocation(code: '097200000', name: 'Zamboanga Del Norte'),
    PsgcLocation(code: '097300000', name: 'Zamboanga Del Sur'),
    PsgcLocation(code: '098300000', name: 'Zamboanga Sibugay'),
  ];

  static String formatAddress({
    String? purok,
    String? barangayName,
    String? municipalityName,
    String? provinceName,
  }) {
    final parts = [
      if (purok != null && purok.isNotEmpty) purok,
      if (barangayName != null && barangayName.isNotEmpty) barangayName,
      if (municipalityName != null && municipalityName.isNotEmpty)
        municipalityName,
      if (provinceName != null && provinceName.isNotEmpty) provinceName,
    ];
    return parts.join(', ');
  }
}
