import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

const RECOVERY_SESSION_KEY = "academiahq-password-recovery-user";

supabase.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY" && session?.user.id) {
    sessionStorage.setItem(RECOVERY_SESSION_KEY, session.user.id);
  } else if (event === "SIGNED_OUT") {
    sessionStorage.removeItem(RECOVERY_SESSION_KEY);
  }
});

export default function SetPassword() {
  const [recoverySession, setRecoverySession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session?.user.id) setRecoverySession(true);
      if (event === "SIGNED_OUT") {
        sessionStorage.removeItem(RECOVERY_SESSION_KEY);
        setRecoverySession(false);
      }
    });
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) {
        setRecoverySession(false);
        setError("This password setup link could not be verified. Request a new link.");
        return;
      }
      setRecoverySession(
        Boolean(
          data.session &&
          sessionStorage.getItem(RECOVERY_SESSION_KEY) === data.session.user.id,
        ),
      );
    }).catch((sessionError: unknown) => {
      if (!active) return;
      setRecoverySession(false);
      setError(sessionError instanceof Error
        ? sessionError.message
        : "This password setup link could not be verified. Request a new link.");
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!recoverySession) {
      setError("This password setup link is invalid or has expired. Request a new link.");
      return;
    }
    if (password.length < 8) {
      setError("Your password must be at least 8 characters.");
      return;
    }
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }

    setSaving(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      sessionStorage.removeItem(RECOVERY_SESSION_KEY);
      setComplete(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not update your password.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{complete ? "Password updated" : "Set your password"}</CardTitle>
          <CardDescription>
            {complete
              ? "Your account is ready. Sign in with your new password."
              : "Choose a new password for your Academia HQ account."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {complete ? (
            <Button asChild className="w-full">
              <Link to="/">Continue to Academia HQ</Link>
            </Button>
          ) : !recoverySession ? (
            <div className="space-y-4">
              <p role="status" className="text-sm text-muted-foreground">
                Open this page from the secure password setup link in your email. The link may have expired.
              </p>
              <Button asChild variant="outline" className="w-full">
                <Link to="/">Return to Academia HQ</Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="new-password">New password</Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-password">Confirm new password</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                />
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <Button type="submit" className="w-full" disabled={saving}>
                {saving ? "Updating..." : "Update password"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
