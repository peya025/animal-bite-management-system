{{ $heading }}

@foreach($lines as $line)
{{ $line }}

@endforeach
@if($activationCode)
{{ $codeLabel }}: {{ $activationCode }}
@endif
@if($actionUrl)
{{ $actionLabel }}: {{ $actionUrl }}
@endif

{{ $clinicName }}
Please contact the clinic if you need assistance.
