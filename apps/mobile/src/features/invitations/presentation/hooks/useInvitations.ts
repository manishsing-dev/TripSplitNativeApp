// Compatibility export: all app surfaces share one account-scoped inbox.
export {
  usePendingInvitations,
  useSentInvitations,
  useSendInvitation,
  useAcceptInvitation,
  useDeclineInvitation,
  useCancelInvitation,
} from '../../../../hooks/useInvitations';
