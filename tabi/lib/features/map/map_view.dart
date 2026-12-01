import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/services.dart' show rootBundle;
import 'package:google_maps_flutter/google_maps_flutter.dart' as gm;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/data/db.dart' show PlaceKind;
import '../../core/design/widgets.dart';
import '../../core/geo/geo.dart';

class MapPin {
  const MapPin({required this.id, required this.point, required this.kind, this.label, this.saved = false, this.selected = false});
  final String id;
  final GeoPoint point;
  final PlaceKind kind;
  final String? label;
  final bool saved;
  final bool selected;
}

IconData iconForKind(PlaceKind k) => switch (k) {
      PlaceKind.restaurant => LucideIcons.utensils,
      PlaceKind.cafe => LucideIcons.coffee,
      PlaceKind.bar => LucideIcons.wine,
      PlaceKind.shop => LucideIcons.shoppingBag,
      PlaceKind.station => LucideIcons.trainFront,
      PlaceKind.templeShrine => LucideIcons.landmark,
      PlaceKind.park => LucideIcons.trees,
      PlaceKind.museum => LucideIcons.building2,
      PlaceKind.hotel => LucideIcons.bed,
      PlaceKind.attraction => LucideIcons.star,
      PlaceKind.konbini => LucideIcons.store,
      PlaceKind.atm => LucideIcons.banknote,
      PlaceKind.other => LucideIcons.mapPin,
    };

String labelForKind(PlaceKind k) => switch (k) {
      PlaceKind.restaurant => 'Restaurant',
      PlaceKind.cafe => 'Cafe',
      PlaceKind.bar => 'Bar',
      PlaceKind.shop => 'Shop',
      PlaceKind.station => 'Station',
      PlaceKind.templeShrine => 'Temple or shrine',
      PlaceKind.park => 'Park',
      PlaceKind.museum => 'Museum',
      PlaceKind.hotel => 'Hotel',
      PlaceKind.attraction => 'Sight',
      PlaceKind.konbini => 'Convenience store',
      PlaceKind.atm => 'ATM',
      PlaceKind.other => 'Place',
    };

/// The map surface. Uses Google Maps when a key has been provided to the
/// native SDK; otherwise a simple drawn map (demo mode, tests, no key yet).
class TabiMapView extends StatelessWidget {
  const TabiMapView({
    required this.center,
    required this.pins,
    required this.useGoogle,
    this.here,
    this.route = const [],
    this.onPinTap,
    this.onEmptyTap,
    this.bottomPadding = 0,
    super.key,
  });

  final GeoPoint center;
  final List<MapPin> pins;
  final bool useGoogle;
  final GeoPoint? here;
  final List<GeoPoint> route;
  final ValueChanged<String>? onPinTap;
  final VoidCallback? onEmptyTap;
  final double bottomPadding;

  @override
  Widget build(BuildContext context) => useGoogle
      ? _GoogleMapView(
          center: center,
          pins: pins,
          here: here,
          route: route,
          onPinTap: onPinTap,
          onEmptyTap: onEmptyTap,
          bottomPadding: bottomPadding,
        )
      : PaintedMap(center: center, pins: pins, here: here, route: route, onPinTap: onPinTap, onEmptyTap: onEmptyTap);
}

class _GoogleMapView extends StatefulWidget {
  const _GoogleMapView({
    required this.center,
    required this.pins,
    required this.here,
    required this.route,
    required this.onPinTap,
    required this.onEmptyTap,
    required this.bottomPadding,
  });

  final GeoPoint center;
  final List<MapPin> pins;
  final GeoPoint? here;
  final List<GeoPoint> route;
  final ValueChanged<String>? onPinTap;
  final VoidCallback? onEmptyTap;
  final double bottomPadding;

  @override
  State<_GoogleMapView> createState() => _GoogleMapViewState();
}

class _GoogleMapViewState extends State<_GoogleMapView> {
  gm.GoogleMapController? _controller;
  String? _style;
  Brightness? _styleFor;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final b = Theme.of(context).brightness;
    if (b != _styleFor) {
      _styleFor = b;
      rootBundle
          .loadString('assets/map_styles/${b == Brightness.dark ? 'night' : 'day'}.json')
          .then((s) => mounted ? setState(() => _style = s) : null)
          .catchError((Object _) => null);
    }
  }

  @override
  void didUpdateWidget(_GoogleMapView old) {
    super.didUpdateWidget(old);
    if (old.center != widget.center) {
      unawaited(
        _controller?.animateCamera(gm.CameraUpdate.newLatLng(gm.LatLng(widget.center.lat, widget.center.lng))),
      );
    }
  }

  double _hue(MapPin p) => p.selected
      ? gm.BitmapDescriptor.hueRed
      : p.saved
          ? gm.BitmapDescriptor.hueOrange
          : gm.BitmapDescriptor.hueAzure;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return gm.GoogleMap(
      initialCameraPosition: gm.CameraPosition(target: gm.LatLng(widget.center.lat, widget.center.lng), zoom: 15),
      onMapCreated: (c) => _controller = c,
      style: _style,
      myLocationEnabled: widget.here != null,
      myLocationButtonEnabled: false,
      zoomControlsEnabled: false,
      mapToolbarEnabled: false,
      compassEnabled: false,
      padding: EdgeInsets.only(bottom: widget.bottomPadding),
      onTap: (_) => widget.onEmptyTap?.call(),
      markers: {
        for (final p in widget.pins)
          gm.Marker(
            markerId: gm.MarkerId(p.id),
            position: gm.LatLng(p.point.lat, p.point.lng),
            icon: gm.BitmapDescriptor.defaultMarkerWithHue(_hue(p)),
            zIndexInt: p.selected ? 2 : 1,
            onTap: () => widget.onPinTap?.call(p.id),
          ),
      },
      polylines: {
        if (widget.route.length > 1)
          gm.Polyline(
            polylineId: const gm.PolylineId('walk'),
            points: [for (final g in widget.route) gm.LatLng(g.lat, g.lng)],
            color: t.primary,
            width: 5,
            patterns: [gm.PatternItem.dot, gm.PatternItem.gap(8)],
          ),
      },
    );
  }
}

/// A calm drawn map: streets, a river and a park, with real relative
/// positions for pins. Used in demo mode and tests.
class PaintedMap extends StatelessWidget {
  const PaintedMap({
    required this.center,
    required this.pins,
    this.here,
    this.route = const [],
    this.onPinTap,
    this.onEmptyTap,
    super.key,
  });

  final GeoPoint center;
  final List<MapPin> pins;
  final GeoPoint? here;
  final List<GeoPoint> route;
  final ValueChanged<String>? onPinTap;
  final VoidCallback? onEmptyTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return LayoutBuilder(
      builder: (context, box) {
        final size = Size(box.maxWidth, box.maxHeight);
        // Metres per pixel: fit every pin and the traveller, within sane limits.
        var reach = 350.0;
        for (final p in [...pins.map((p) => p.point), ?here, ...route]) {
          reach = math.max(reach, center.distanceTo(p) * 1.25);
        }
        final mpp = (reach * 2 / size.shortestSide).clamp(1.5, 400.0);
        Offset project(GeoPoint g) {
          const mPerDeg = 111320.0;
          final dx = (g.lng - center.lng) * mPerDeg * math.cos(center.lat * math.pi / 180);
          final dy = (g.lat - center.lat) * mPerDeg;
          return Offset(size.width / 2 + dx / mpp, size.height * 0.42 - dy / mpp);
        }

        return GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onEmptyTap,
          child: Stack(
            clipBehavior: Clip.hardEdge,
            children: [
              Positioned.fill(
                child: CustomPaint(
                  painter: _StreetsPainter(
                    tokens: t,
                    route: [for (final g in route) project(g)],
                    here: here == null ? null : project(here!),
                  ),
                ),
              ),
              for (final p in pins)
                Positioned(
                  left: project(p.point).dx - 22,
                  top: project(p.point).dy - (p.selected ? 50 : 44),
                  child: _Pin(pin: p, onTap: () => onPinTap?.call(p.id)),
                ),
            ],
          ),
        );
      },
    );
  }
}

class _Pin extends StatelessWidget {
  const _Pin({required this.pin, required this.onTap});
  final MapPin pin;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final color = pin.selected ? t.primary : (pin.saved ? t.roundel(TabiSection.yen) : t.roundel(TabiSection.map));
    final d = pin.selected ? 44.0 : 36.0;
    return Semantics(
      button: true,
      label: '${pin.label ?? labelForKind(pin.kind)}${pin.saved ? ', saved' : ''}',
      child: GestureDetector(
        onTap: onTap,
        child: SizedBox(
          width: 44,
          height: 50,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              Container(
                width: d,
                height: d,
                decoration: BoxDecoration(
                  color: color,
                  shape: BoxShape.circle,
                  border: Border.all(color: t.surface, width: 2),
                ),
                child: Icon(iconForKind(pin.kind), size: d * 0.5, color: pin.selected ? t.onPrimary : t.onRoundel),
              ),
              Container(width: 3, height: 6, color: color),
            ],
          ),
        ),
      ),
    );
  }
}

class _StreetsPainter extends CustomPainter {
  _StreetsPainter({required this.tokens, required this.route, required this.here});
  final TabiTokens tokens;
  final List<Offset> route;
  final Offset? here;

  @override
  void paint(Canvas canvas, Size size) {
    final t = tokens;
    final land = t.isDark ? const Color(0xFF211C17) : const Color(0xFFEDE6D6);
    final road = t.isDark ? const Color(0xFF352E26) : const Color(0xFFFFFCF5);
    final water = t.isDark ? const Color(0xFF15262F) : const Color(0xFFB9D3E0);
    final park = t.isDark ? const Color(0xFF26301F) : const Color(0xFFD9E3C4);
    canvas.drawRect(Offset.zero & size, Paint()..color = land);

    // River and park.
    final river = Path()
      ..moveTo(size.width * 0.78, 0)
      ..quadraticBezierTo(size.width * 0.62, size.height * 0.3, size.width * 0.95, size.height * 0.55)
      ..lineTo(size.width, size.height * 0.5)
      ..lineTo(size.width, 0)
      ..close();
    canvas.drawPath(river, Paint()..color = water);
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(size.width * 0.06, size.height * 0.08, size.width * 0.28, size.height * 0.16),
        const Radius.circular(18),
      ),
      Paint()..color = park,
    );

    // Street grid, slightly skewed so it reads as a city, not graph paper.
    final minor = Paint()
      ..color = road
      ..strokeWidth = 6
      ..strokeCap = StrokeCap.round;
    final major = Paint()
      ..color = road
      ..strokeWidth = 12
      ..strokeCap = StrokeCap.round;
    for (var i = -2; i < 9; i++) {
      final x = size.width * (0.02 + i * 0.16);
      canvas.drawLine(Offset(x, -10), Offset(x + size.width * 0.1, size.height + 10), i == 3 ? major : minor);
    }
    for (var i = 0; i < 9; i++) {
      final y = size.height * (0.04 + i * 0.13);
      canvas.drawLine(Offset(-10, y + 14), Offset(size.width + 10, y - 14), i == 3 ? major : minor);
    }

    // Railway.
    final rail = Paint()
      ..color = t.ink2.withValues(alpha: 0.6)
      ..strokeWidth = 3;
    final a = Offset(-10, size.height * 0.66), b = Offset(size.width + 10, size.height * 0.5);
    canvas.drawLine(a, b, rail);

    // Walking route: dotted in the accent colour.
    if (route.length > 1) {
      final dot = Paint()..color = t.primary;
      for (var i = 0; i < route.length - 1; i++) {
        final from = route[i], to = route[i + 1];
        final len = (to - from).distance;
        for (var d = 0.0; d <= len; d += 10) {
          canvas.drawCircle(Offset.lerp(from, to, len == 0 ? 0 : d / len)!, 3, dot);
        }
      }
    }

    // The traveller: blue dot with an accuracy ring.
    final h = here;
    if (h != null) {
      canvas.drawCircle(h, 18, Paint()..color = t.accent.withValues(alpha: 0.18));
      canvas.drawCircle(h, 8, Paint()..color = t.surface);
      canvas.drawCircle(h, 6, Paint()..color = t.accent);
    }
  }

  @override
  bool shouldRepaint(_StreetsPainter old) => old.route != route || old.here != here || old.tokens != tokens;
}
