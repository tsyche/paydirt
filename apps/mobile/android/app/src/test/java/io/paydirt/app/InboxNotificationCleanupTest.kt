package io.paydirt.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class InboxNotificationCleanupTest {
  @Test fun keepsPushesThatArriveDuringTheInboxFetch() {
    assertFalse(shouldCancelInboxNotification("paydirt-inbox:new", 101, 100, emptySet()))
    assertFalse(shouldCancelInboxNotification("paydirt-inbox:new", 100, 100, emptySet()))
  }

  @Test fun cancelsOnlyOlderInboxPushesMissingFromTheSnapshot() {
    assertTrue(shouldCancelInboxNotification("paydirt-inbox:archived", 99, 100, emptySet()))
    assertFalse(shouldCancelInboxNotification("paydirt-inbox:active", 99, 100, setOf("active")))
    assertFalse(shouldCancelInboxNotification("chore-timer", 99, 100, emptySet()))
  }
}
