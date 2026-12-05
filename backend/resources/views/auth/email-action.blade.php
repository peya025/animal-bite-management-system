<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>Tagoloan ABTC Patient Portal</title></head>
<body style="font-family:Arial,sans-serif;background:#f3f6f5;color:#243c36;margin:0;padding:24px;">
<main style="max-width:460px;margin:auto;background:white;padding:24px;border-top:6px solid #087f6c;">
<h1 style="font-size:24px;">{{ $mode === 'activate' ? 'Activate Patient Portal' : 'Reset password' }}</h1>
@if(session('status'))<p role="status">{{ session('status') }}</p>@else
<p>{{ $mode === 'activate' ? 'Enter your registered email, your activation code, and choose a password.' : 'Enter your registered email, your reset code, and a new password.' }}</p>
@if($errors->any())<div role="alert" style="background:#fef2f2;border:1px solid #fecaca;color:#991b1b;padding:10px 12px;margin:0 0 16px;">@foreach($errors->all() as $error)<p style="margin:4px 0;">{{ $error }}</p>@endforeach</div>@endif
<form method="post" action="{{ url('/patient-portal/'.$mode) }}">@csrf
<label for="email">Email<br><input id="email" type="email" name="email" value="{{ old('email') }}" required maxlength="255" autocomplete="email" style="width:95%;padding:10px;margin:8px 0 16px;"></label><br>
<div id="token-field" data-show-token-field="{{ ($errors->has('token') || $errors->has('email')) ? '1' : '0' }}">
<label for="token">{{ $mode === 'activate' ? 'Activation code' : 'Reset code' }}<br><input id="token" type="text" name="token" required minlength="64" maxlength="64" autocomplete="off" spellcheck="false" style="width:95%;padding:10px;margin:8px 0 16px;"></label><br>
</div>
<p id="token-loaded-notice" hidden style="font-size:13px;color:#087f6c;margin:0 0 16px;">{{ $mode === 'activate' ? 'Activation code loaded from your email link.' : 'Reset code loaded from your email link.' }}</p>
<label for="password">New password<br><input id="password" type="password" name="password" required minlength="8" autocomplete="new-password" style="width:95%;padding:10px;margin:8px 0 16px;"></label><br>
<label for="password_confirmation">Confirm password<br><input id="password_confirmation" type="password" name="password_confirmation" required minlength="8" autocomplete="new-password" style="width:95%;padding:10px;margin:8px 0 16px;"></label><br>
<button style="padding:12px 20px;background:#087f6c;color:white;border:0;cursor:pointer;" type="submit">{{ $mode === 'activate' ? 'Activate account' : 'Change password' }}</button>
</form>
@endif
<script src="{{ asset('js/email-action.js') }}"></script>
<p style="font-size:13px;">Tagoloan Animal Bite Treatment Center</p></main></body></html>
