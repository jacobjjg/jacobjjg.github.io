/// Every error the UI can show. Raw exception text never reaches the screen.
sealed class AppFailure implements Exception {
  const AppFailure();
}

class OfflineFailure extends AppFailure {
  const OfflineFailure();
}

class TimeoutFailure extends AppFailure {
  const TimeoutFailure();
}

class MissingKeyFailure extends AppFailure {
  const MissingKeyFailure(this.service);
  final String service; // 'OpenAI' | 'Google'
}

class UnauthorizedFailure extends AppFailure {
  const UnauthorizedFailure(this.service);
  final String service;
}

class RateLimitedFailure extends AppFailure {
  const RateLimitedFailure();
}

class QuotaFailure extends AppFailure {
  const QuotaFailure();
}

class CapReachedFailure extends AppFailure {
  const CapReachedFailure();
}

class PermissionFailure extends AppFailure {
  const PermissionFailure(this.what);
  final String what; // 'microphone' | 'camera' | 'location'
}

class UpstreamFailure extends AppFailure {
  const UpstreamFailure(this.status, [this.code]);
  final int status;
  final String? code;
}

class ParseFailure extends AppFailure {
  const ParseFailure();
}

class UnknownFailure extends AppFailure {
  const UnknownFailure([this.debug]);
  final String? debug; // for diagnostics only, never shown
}

/// One place for human copy.
String failureCopy(AppFailure f) => switch (f) {
      OfflineFailure() => 'No connection. This needs the internet.',
      TimeoutFailure() => 'That took too long. Check your signal and try again.',
      MissingKeyFailure(:final service) => 'Add your $service key in Settings to use this.',
      UnauthorizedFailure(:final service) => 'Your $service key was rejected. Check it in Settings.',
      RateLimitedFailure() => 'Too many requests right now. Wait a moment and try again.',
      QuotaFailure() => 'Your OpenAI account is out of credit or over its limit.',
      CapReachedFailure() => 'Daily spending cap reached. Raise it in Settings or try again tomorrow.',
      PermissionFailure(:final what) => 'Bilingual needs $what access. Turn it on in iOS Settings.',
      UpstreamFailure() => 'The service had a problem. Try again in a moment.',
      ParseFailure() => 'The reply could not be read. Try again.',
      UnknownFailure() => 'Something went wrong. Try again.',
    };

AppFailure failureFromStatus(int status, String service, {String? code}) {
  if (code == 'insufficient_quota') return const QuotaFailure();
  return switch (status) {
    401 || 403 => UnauthorizedFailure(service),
    429 => const RateLimitedFailure(),
    _ => UpstreamFailure(status, code),
  };
}
