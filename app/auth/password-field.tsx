"use client";

import { useId, useState } from "react";

export function PasswordField({ label = "Password", newPassword = false }: { label?: string; newPassword?: boolean }) {
  const id = useId();
  const [visible, setVisible] = useState(false);

  return <div className="auth-field">
    <label htmlFor={id}>{label}</label>
    <div className="auth-password">
      <input id={id} name="password" type={visible ? "text" : "password"}
        autoComplete={newPassword ? "new-password" : "current-password"}
        minLength={newPassword ? 8 : undefined} maxLength={newPassword ? 128 : undefined}
        placeholder={newPassword ? "At least 8 characters" : "Enter your password"} required />
      <button type="button" onClick={() => setVisible(!visible)} aria-controls={id}
        aria-label={visible ? "Hide password" : "Show password"}>{visible ? "Hide" : "Show"}</button>
    </div>
  </div>;
}
