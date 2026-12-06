<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>Tagoloan ABTC Patient Portal</title>
<style>
.field-group{margin-bottom:14px;}
.field-label{display:block;font-weight:600;font-size:14px;margin-bottom:6px;}
.field-input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #9ca3af;border-radius:4px;font-size:14px;}
.field-input:focus{outline:2px solid #087f6c;outline-offset:1px;border-color:#087f6c;}
.field-input.is-invalid{border-color:#dc2626;background:#fef2f2;}
.field-input.is-invalid:focus{outline-color:#dc2626;border-color:#dc2626;}
.field-error{color:#b91c1c;font-size:13px;margin:4px 0 0;}
</style>
</head>
<body style="font-family:Arial,sans-serif;background:#f3f6f5;color:#243c36;margin:0;padding:24px;">
<main style="max-width:460px;margin:auto;background:white;padding:24px;border-top:6px solid #087f6c;">
<h1 style="font-size:24px;">{{ $mode === 'activate' ? 'Activate Patient Portal' : 'Reset password' }}</h1>
@if(session('status'))<p role="status">{{ session('status') }}</p>@else
<p>{{ $mode === 'activate' ? 'Enter your registered email, your activation code, and choose a password.' : 'Enter your registered email, your reset code, and a new password.' }}</p>
@if($errors->any())<div role="alert" style="background:#fef2f2;border:1px solid #fecaca;color:#991b1b;padding:10px 12px;margin:0 0 16px;">@foreach($errors->all() as $error)<p style="margin:4px 0;">{{ $error }}</p>@endforeach</div>@endif
<form id="email-action-form" method="post" action="{{ url('/patient-portal/'.$mode) }}" data-mode="{{ $mode }}" novalidate>@csrf
<div class="field-group">
<label class="field-label" for="email">Email</label>
<input id="email" class="field-input" type="email" name="email" value="{{ old('email') }}" required maxlength="255" autocomplete="email" aria-describedby="email-error">
<p id="email-error" class="field-error" role="alert" hidden></p>
</div>
<div id="token-field" class="field-group" data-show-token-field="{{ ($errors->has('token') || $errors->has('email')) ? '1' : '0' }}">
<label class="field-label" for="token">{{ $mode === 'activate' ? 'Activation code' : 'Reset code' }}</label>
<input id="token" class="field-input" type="text" name="token" required minlength="64" maxlength="64" autocomplete="off" spellcheck="false" aria-describedby="token-error">
<p id="token-error" class="field-error" role="alert" hidden></p>
</div>
<p id="token-loaded-notice" hidden style="font-size:13px;color:#087f6c;margin:0 0 16px;">{{ $mode === 'activate' ? 'Activation code loaded from your email link.' : 'Reset code loaded from your email link.' }}</p>
<div class="field-group">
<label class="field-label" for="password">New password</label>
<input id="password" class="field-input" type="password" name="password" required minlength="8" autocomplete="new-password" aria-describedby="password-error">
<p id="password-error" class="field-error" role="alert" hidden></p>
</div>
<div class="field-group">
<label class="field-label" for="password_confirmation">Confirm password</label>
<input id="password_confirmation" class="field-input" type="password" name="password_confirmation" required minlength="8" autocomplete="new-password" aria-describedby="password_confirmation-error">
<p id="password_confirmation-error" class="field-error" role="alert" hidden></p>
</div>
<button style="padding:12px 20px;background:#087f6c;color:white;border:0;cursor:pointer;border-radius:4px;" type="submit">{{ $mode === 'activate' ? 'Activate account' : 'Change password' }}</button>
</form>
@endif
<script src="{{ asset('js/email-action.js') }}"></script>
<p style="font-size:13px;">Tagoloan Animal Bite Treatment Center</p></main></body></html>
