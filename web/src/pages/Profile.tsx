import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useBlocker } from 'react-router-dom'
import * as z from 'zod/mini'
import { ApiError } from '../api/client'
import type { Profile as ProfileData } from '../api/schemas'
import { deleteMe, getProfile, putProfile } from '../api/vault'
import { useAuth, useSession } from '../auth/useAuth'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ErrorMessage } from '../components/ErrorMessage'
import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Spinner } from '../components/ui/Spinner'
import { TextField } from '../components/ui/TextField'
import { PageHeader } from '../components/PageHeader'

const ProfileFormSchema = z.object({
  email: z.pipe(
    z.string().check(z.trim(), z.minLength(1, { error: 'Enter your email address.' })),
    z.email({ error: 'Enter a valid email address, like you@example.com.' }),
  ),
  address: z
    .string()
    .check(z.trim(), z.maxLength(200, { error: 'Keep the address under 200 characters.' })),
})
type ProfileForm = z.infer<typeof ProfileFormSchema>

export function Profile() {
  const { token } = useSession()
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: async ({ signal }) => {
      try {
        return await getProfile(token, signal)
      } catch (err) {
        // A new user has no profile until they save one: that's an empty form, not an error.
        if (err instanceof ApiError && err.status === 404) return null
        throw err
      }
    },
  })

  return (
    <div>
      <PageHeader title="Profile" lead="How to reach you." />
      <div className="relative -mt-14 max-w-2xl space-y-8">
        {profile.isPending && <ProfileSkeleton />}
        {profile.isError && (
          <ErrorMessage title="Couldn’t load your profile" error={profile.error}>
            <Button variant="secondary" onClick={() => void profile.refetch()}>
              Try again
            </Button>
          </ErrorMessage>
        )}
        {profile.isSuccess && <ProfileEditor saved={profile.data} />}
        <DangerZone />
      </div>
    </div>
  )
}

/**
 * Stands in for the form while it loads, at the form's own size, so the danger zone below doesn't
 * jump down when the form arrives (Lighthouse measured a layout shift of 0.16 before this).
 */
function ProfileSkeleton() {
  const field = (
    <div className="flex flex-col gap-1.5" aria-hidden="true">
      <div className="h-[1.55rem] w-20 rounded bg-sunken" />
      <div className="h-12 rounded-lg border-[1.5px] border-border bg-sunken" />
    </div>
  )
  return (
    <Card className="space-y-4">
      {field}
      {field}
      <p className="flex items-center gap-2 text-sm text-muted">
        <Spinner label={null} /> Loading your profile…
      </p>
      <div className="h-11 w-[74px] rounded-lg bg-sunken" aria-hidden="true" />
    </Card>
  )
}

function ProfileEditor({ saved }: { saved: ProfileData | null }) {
  const { token } = useSession()
  const queryClient = useQueryClient()
  const [justSaved, setJustSaved] = useState(false)
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<ProfileForm>({
    resolver: zodResolver(ProfileFormSchema),
    defaultValues: { email: saved?.email ?? '', address: saved?.address ?? '' },
  })

  const save = useMutation({
    mutationFn: (values: ProfileForm) => putProfile(token, values),
    onSuccess: (updated) => {
      queryClient.setQueryData(['profile'], updated)
      reset({ email: updated.email, address: updated.address }) // the saved values are the new baseline
      setJustSaved(true)
    },
    onError: (err) => {
      setError('root.server', {
        message: err instanceof ApiError && err.status === 400 ? err.message : undefined,
      })
    },
  })

  // Warn before leaving with unsaved changes: in-app navigation via the router, tab close via the browser.
  const blocker = useBlocker(isDirty && !save.isPending)
  useEffect(() => {
    if (!isDirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [isDirty])

  const serverError = errors.root?.server

  return (
    <Card>
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit((values) => {
          setJustSaved(false)
          save.mutate(values)
        })}
        onChange={() => setJustSaved(false)}
      >
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <TextField
          label="Address"
          autoComplete="street-address"
          error={errors.address?.message}
          {...register('address')}
        />
        <p className="text-sm text-muted">
          Your email and address are encrypted with a key unique to your account.
        </p>

        {serverError && (
          <ErrorMessage
            title="Couldn’t save your profile"
            error={save.error}
            message={serverError.message}
          />
        )}
        <div aria-live="polite">
          {justSaved && !isDirty && <Alert tone="success">Saved.</Alert>}
        </div>

        {blocker.state === 'blocked' && (
          <Alert tone="warning" title="You have unsaved changes">
            <div className="mt-2 flex gap-2">
              <Button variant="secondary" onClick={() => blocker.reset()}>
                Stay
              </Button>
              <Button variant="ghost" onClick={() => blocker.proceed()}>
                Leave without saving
              </Button>
            </div>
          </Alert>
        )}

        <Button type="submit" disabled={!isDirty} loading={save.isPending}>
          Save
        </Button>
      </form>
    </Card>
  )
}

function DangerZone() {
  const { token } = useSession()
  const { signOut } = useAuth()
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)

  const remove = useMutation({
    mutationFn: () => deleteMe(token),
    onSuccess: () => {
      queryClient.clear()
      signOut('Your account was deleted. Its data can no longer be read by anyone.')
    },
  })

  return (
    <section aria-labelledby="danger-zone" className="space-y-3 border-t border-border pt-8">
      <h2 id="danger-zone" className="text-xl font-bold">
        Danger zone
      </h2>
      <p className="text-muted">
        Deleting your account destroys its encryption key, so your email and address become
        permanently unreadable, including in backups. This can’t be undone.
      </p>
      <Button variant="danger" onClick={() => setConfirming(true)}>
        Delete account
      </Button>
      <ConfirmDialog
        open={confirming}
        title="Delete your account?"
        confirmLabel="Delete account"
        confirmText="DELETE"
        busy={remove.isPending}
        error={
          remove.isError && (
            <ErrorMessage title="Couldn’t delete your account" error={remove.error} />
          )
        }
        onConfirm={() => remove.mutate()}
        onCancel={() => {
          remove.reset()
          setConfirming(false)
        }}
      >
        <p>Your profile will be permanently unreadable. Your order history stays.</p>
      </ConfirmDialog>
    </section>
  )
}
