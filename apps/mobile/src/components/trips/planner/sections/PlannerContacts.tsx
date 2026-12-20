import React from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { showConfirmDialog } from '../../../../utils/dialog';
import { IContact } from '../../../../types/travelPlan.types';
import { EmptyState } from '../../../ui/EmptyState';
import { SectionHeader, ContactCard } from './PlannerControls';
import { contactListStyles } from './plannerStyles';
import { type PlannerWorkspace } from './usePlannerWorkspace';

export const PlannerContacts = ({
  theme,
  contacts,
  openWizard,
  isDesktop,
  deleteContact,
  setPrimaryContact,
}: Pick<
  PlannerWorkspace,
  | 'theme'
  | 'contacts'
  | 'openWizard'
  | 'isDesktop'
  | 'deleteContact'
  | 'setPrimaryContact'
>) => (
  <Animated.View entering={FadeIn} style={{ gap: 14 }}>
    <SectionHeader
      title="Directory & Emergency"
      icon="users"
      iconColor={theme.colors.success}
      count={contacts.length}
      action={{ label: 'Add Contact', onPress: () => openWizard('contact') }}
    />
    {contacts.length === 0 ? (
      <EmptyState
        icon="phone"
        title="Directory Empty"
        description="Keep emergency contacts, hotels, embassies, and insurance info at hand."
        actionLabel="Add Contact"
        onAction={() => openWizard('contact')}
      />
    ) : (
      <View style={contactListStyles(isDesktop)}>
        {contacts.map((contact: IContact) => (
          <View
            key={contact._id}
            style={{
              flex: isDesktop ? 1 : undefined,
              minWidth: isDesktop ? 320 : undefined,
            }}
          >
            <ContactCard
              contact={contact}
              onEdit={() => openWizard('contact', contact)}
              onDelete={() => {
                showConfirmDialog({
                  title: 'Delete Contact',
                  message: 'Are you sure?',
                  cancelLabel: 'Cancel',
                  confirmLabel: 'Delete',
                  destructive: true,
                  onConfirm: () => deleteContact(contact._id!),
                });
              }}
              onSetPrimary={() =>
                setPrimaryContact({
                  contactId: contact._id!,
                  type: contact.type,
                })
              }
              showSetPrimary={
                !contact.isPrimary &&
                contacts.filter((c: IContact) => c.type === contact.type)
                  .length > 1
              }
            />
          </View>
        ))}
      </View>
    )}
  </Animated.View>
);
