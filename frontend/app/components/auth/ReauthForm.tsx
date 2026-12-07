import { elevate } from "@/api/auth";
import { Alert } from "@/components/stacks-ui/Alert";
import Button from "@/components/stacks-ui/Button";
import Input from "@/components/stacks-ui/Input";
import { getAuthRedirectPath } from "@/lib/navigation";
import { User } from "@/types";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Controller, SubmitHandler, useForm } from "react-hook-form";
import { useLocation } from "react-router";

interface FormValues {
  password: string;
}

interface ReauthFormProps {
  user: User;
}

/**
 * Asks a signed-in user for their password before a sensitive action, then
 * sends them back to the page that asked (see `withAuthRedirect`).
 */
export default function ReauthForm({ user }: ReauthFormProps) {
  const location = useLocation();

  const { control, handleSubmit } = useForm<FormValues>({
    defaultValues: { password: "" }
  });

  const mutation = useMutation({
    mutationFn: ({ password }: FormValues) => elevate(password),
    onSuccess: () => {
      window.location.replace(getAuthRedirectPath(location));
    }
  });

  const onSubmit: SubmitHandler<FormValues> = (values) =>
    mutation.mutate(values);

  return (
    <>
      <div className="space-y-1 text-center">
        <h1 className="text-carbon-700 text-body-50 font-sans font-semibold">
          Confirm it's you
        </h1>
        <p className="text-fg-muted text-body-20 font-sans">
          Enter your password to continue as{" "}
          <span className="text-fg font-semibold">{user.username}</span>.
        </p>
      </div>

      <form
        method="post"
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="mt-10 flex flex-col gap-6"
      >
        {/* Lets password managers match the saved login for this account. */}
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={user.username}
          readOnly
          hidden
        />

        <Controller
          name="password"
          control={control}
          rules={{ required: "Please enter your password" }}
          render={({ field, fieldState }) => (
            <Input
              {...field}
              id="password"
              type="password"
              label="Password"
              placeholder="Enter your password"
              autoComplete="current-password"
              error={fieldState.error?.message}
            />
          )}
        />

        <Button
          type="submit"
          size="lg"
          pill={false}
          className="w-full"
          disabled={mutation.isPending}
          aria-busy={mutation.isPending || undefined}
        >
          {mutation.isPending ? (
            <>
              <Loader2 className="mr-2 size-4 animate-spin" />
              Confirming…
            </>
          ) : (
            "Continue"
          )}
        </Button>

        {mutation.isError && (
          <Alert variant="form" intent="error">
            {mutation.error.message}
          </Alert>
        )}
      </form>
    </>
  );
}
