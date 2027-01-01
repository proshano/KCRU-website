// The private record described in lib/staffSettings.js. Staff edit most of it on the admin
// pages. Studio is for the password, and the way back in when nobody can sign in there.

const emailList = (name, title, description) => ({
  name,
  title,
  description,
  type: 'array',
  of: [{ type: 'string', validation: (Rule) => Rule.email() }],
})

const staffSettings = {
  name: 'staffSettings',
  title: 'Staff Settings',
  type: 'document',
  fields: [
    emailList(
      'approvalAdmins',
      'Approval Admins',
      'Who can approve study changes and gets the emails about them. Edited at /admin/people.'
    ),
    emailList(
      'updateAdmins',
      'Update Email Admins',
      'Who can send study updates and newsletters. Edited at /admin/people.'
    ),
    emailList(
      'coordinators',
      'Study Coordinators',
      'Who else can sign in to the Study Manager. Edited at /admin/people.'
    ),
    emailList(
      'socialApprovers',
      'Social Media Post Emails',
      'Who gets the email about new publications that could be posted on X. Leave empty to use the approval admins. Edited at /admin/people.'
    ),
    {
      name: 'replyToEmail',
      title: 'Reply-To Email',
      type: 'string',
      description: 'Where replies to the emails from the website go. Edited at /admin/people.',
      validation: (Rule) => Rule.email(),
    },
    emailList(
      'testRecipients',
      'Test Recipients',
      'The only people who get study updates and newsletters while test mode is on. Edited at /admin/updates.'
    ),
    emailList(
      'digestPilotRecipients',
      'Research Digest Pilot Recipients',
      'The only people who get the research digest while pilot mode is on. Edited at /admin/research-digest.'
    ),
    {
      name: 'maintenancePassword',
      title: 'Maintenance Password',
      type: 'string',
      description: 'Lets staff see the website while maintenance mode is on. The switch for it is in Site Settings.',
    },
  ],
  preview: { prepare: () => ({ title: 'Staff Settings' }) },
}

export default staffSettings
