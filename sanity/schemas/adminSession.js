// Written by the site when it emails a study approval link (lib/adminSessionTokens.js).
// Older records hold a `token` or `codeHash` instead of a `tokenHash`; the site no
// longer reads those and they can be deleted.
const adminSession = {
  name: 'adminSession',
  title: 'Admin Sessions',
  type: 'document',
  fields: [
    {
      name: 'email',
      title: 'Email',
      type: 'string'
    },
    {
      name: 'tokenHash',
      title: 'Token Hash',
      type: 'string',
      readOnly: true,
      description: 'SHA-256 of the token in the approval link. The token itself is not stored.'
    },
    {
      name: 'token',
      title: 'Token (no longer used)',
      type: 'string',
      readOnly: true,
      description: 'Only on older records. The site no longer accepts it.'
    },
    {
      name: 'codeHash',
      title: 'Code Hash',
      type: 'string'
    },
    {
      name: 'codeExpiresAt',
      title: 'Code Expires At',
      type: 'datetime'
    },
    {
      name: 'codeUsedAt',
      title: 'Code Used At',
      type: 'datetime'
    },
    {
      name: 'createdAt',
      title: 'Created At',
      type: 'datetime'
    },
    {
      name: 'expiresAt',
      title: 'Expires At',
      type: 'datetime'
    },
    {
      name: 'revoked',
      title: 'Revoked',
      type: 'boolean',
      initialValue: false
    }
  ],
  preview: {
    select: {
      email: 'email',
      expiresAt: 'expiresAt',
      revoked: 'revoked'
    },
    prepare({ email, expiresAt, revoked }) {
      const date = expiresAt ? new Date(expiresAt).toLocaleString() : 'no expiry'
      return {
        title: email || 'Unknown admin',
        subtitle: `${revoked ? 'revoked' : 'active'} - expires ${date}`
      }
    }
  },
  orderings: [
    {
      title: 'Created At (desc)',
      name: 'createdAtDesc',
      by: [{ field: 'createdAt', direction: 'desc' }]
    }
  ]
}

export default adminSession
