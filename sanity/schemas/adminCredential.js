import AdminPasswordInput from '../components/AdminPasswordInput'

// Password sign-in has been removed; staff sign in with Microsoft. Nothing reads
// this type any more. It stays registered so that an existing record can be opened
// and deleted in Studio.
const adminCredential = {
  name: 'adminCredential',
  title: 'Admin Credentials (no longer used)',
  type: 'document',
  fields: [
    {
      name: 'email',
      title: 'Admin Email',
      type: 'string',
      validation: Rule =>
        Rule.required().regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, { name: 'email' })
    },
    {
      name: 'passwordHash',
      title: 'Admin Password',
      type: 'string',
      description: 'No longer used. Password sign-in has been removed, so this record can be deleted.',
      components: {
        input: AdminPasswordInput
      }
    },
    {
      name: 'disabled',
      title: 'Disabled',
      type: 'boolean',
      description: 'Disable password sign-in for this email.',
      initialValue: false
    }
  ],
  preview: {
    select: {
      email: 'email',
      disabled: 'disabled',
      passwordHash: 'passwordHash'
    },
    prepare({ email, disabled, passwordHash }) {
      const status = disabled ? 'disabled' : 'active'
      const passwordStatus = passwordHash ? 'password set' : 'no password'
      return {
        title: email || 'Unknown admin',
        subtitle: `${status} · ${passwordStatus}`
      }
    }
  }
}

export default adminCredential
