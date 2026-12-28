import React from 'react';
import { View, Text, Pressable } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { showToast } from '../../../../utils/toast';
import { haptics } from '../../../../utils/haptics';
import { Badge, Card } from '../../../ui';
import { EmptyState } from '../../../ui/EmptyState';
import { SectionHeader } from './PlannerControls';
import {
  ownsPlannerDocument,
  plannerDocumentOwners,
} from '../../../../utils/plannerDocumentPrivacy';
import { type PlannerWorkspace } from './usePlannerWorkspace';

export const PlannerDocuments = ({
  theme,
  documents,
  openWizard,
  expiringDocs,
  verifyDocument,
}: Pick<
  PlannerWorkspace,
  'theme' | 'documents' | 'openWizard' | 'expiringDocs' | 'verifyDocument'
>) => (
  <Animated.View entering={FadeIn} style={{ gap: 14 }}>
    <SectionHeader
      title="Travel Documents Vault"
      icon="file-text"
      iconColor={theme.colors.warning}
      count={documents.length}
      action={{
        label: 'Add Document',
        onPress: () => openWizard('document'),
      }}
    />
    {expiringDocs.length > 0 && (
      <Card
        variant="outlined"
        padding={12}
        style={{
          borderColor: theme.colors.warning,
          backgroundColor: theme.colors.surface,
        }}
      >
        <Text
          style={{
            fontSize: 13,
            fontWeight: '700',
            color: theme.colors.warning,
          }}
        >
          {expiringDocs.length} document(s) expiring within 30 days
        </Text>
      </Card>
    )}
    {documents.length === 0 ? (
      <EmptyState
        icon="file-text"
        title="No Travel Documents"
        description="Store passports, visas, travel insurance, and reservation confirmations here."
        actionLabel="Add Document"
        onAction={() => openWizard('document')}
      />
    ) : (
      <View style={{ gap: 10 }}>
        {documents.map((doc: any, idx: number) => (
          <Card key={doc._id || idx} variant="outlined" padding={14}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 15,
                      fontWeight: '700',
                      color: theme.colors.textPrimary,
                    }}
                  >
                    {doc.name}
                  </Text>
                  <Badge
                    label={String(doc.type || 'other').toUpperCase()}
                    variant="info"
                  />
                </View>
                {(doc.documentNumber || doc.number) &&
                ownsPlannerDocument(doc, plannerDocumentOwners()) ? (
                  <Text
                    style={{
                      fontSize: 12,
                      color: theme.colors.textSecondary,
                    }}
                  >
                    Ref: {doc.documentNumber || doc.number}
                  </Text>
                ) : null}
                {doc.expiryDate ? (
                  <Text
                    style={{
                      fontSize: 12,
                      color: theme.colors.textTertiary,
                    }}
                  >
                    Expires: {new Date(doc.expiryDate).toLocaleDateString()}
                  </Text>
                ) : null}
              </View>

              {doc.verified ? (
                <Badge label="Verified" variant="success" />
              ) : ownsPlannerDocument(doc, plannerDocumentOwners()) ? (
                <Pressable
                  onPress={() => {
                    if (!doc._id) return;
                    haptics.selection();
                    verifyDocument(doc._id, {
                      onSuccess: () =>
                        showToast.success(
                          'Verified',
                          `${doc.name} marked verified.`,
                        ),
                    });
                  }}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 10,
                    backgroundColor: theme.colors.accent,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: theme.colors.accentOn,
                    }}
                  >
                    Verify
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </Card>
        ))}
      </View>
    )}
  </Animated.View>
);
