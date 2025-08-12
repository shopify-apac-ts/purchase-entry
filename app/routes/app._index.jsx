import { useEffect, useState } from "react";
import { useFetcher, useLoaderData } from "@remix-run/react";
import {
  Page,
  Layout,
  Text,
  Card,
  Button,
  BlockStack,
  Box,
  List,
  Link,
  InlineStack,
  Modal,
  TextField,
  FormLayout,
  Combobox,
  Listbox,
  Icon,
  Select,
} from "@shopify/polaris";
import { SearchIcon, ExternalIcon } from "@shopify/polaris-icons";
import { TitleBar, useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  try {
    // Fetch data from localhost:3000 with POST command and mysql-command header
    const mysqlResponse = await fetch('http://localhost:3000', {
      method: 'POST',
      headers: {
        'mysql-command': 'SELECT * FROM entry_sheet'
      }
    });

    // Capture the response
    const mysqlData = await mysqlResponse.json();
    
    // Fetch customers from Shopify
    const customersResponse = await admin.graphql(
      `#graphql
        query getCustomers($first: Int!) {
          customers(first: $first) {
            edges {
              node {
                id
                displayName
                defaultEmailAddress {
                  emailAddress
                }
                defaultPhoneNumber {
                  phoneNumber
                }
                createdAt
                updatedAt
              }
            }
            pageInfo {
              hasNextPage
              endCursor
            }
          }
        }`,
      {
        variables: {
          first: 250, // Fetch up to 250 customers
        },
        apiVersion: "2025-07"
      }
    );

    const customersData = await customersResponse.json();
    
    // Return both MySQL data and customers
    return { 
      mysqlData: mysqlData,
      customers: customersData.data?.customers?.edges || []
    };
  } catch (error) {
    console.error('Error fetching data:', error);
    return { mysqlData: null, customers: [], error: error.message };
  }
};

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  
  const formData = await request.formData();
  const actionType = formData.get('actionType');
  
  if (actionType === 'createProduct') {
    try {
      const recordId = formData.get('recordId');
      
      // Create a new product with placeholder name
      const productResponse = await admin.graphql(
        `#graphql
          mutation productCreate($product: ProductCreateInput!) {
            productCreate(product: $product) {
              product {
                id
                handle
                title
              }
              userErrors {
                field
                message
              }
            }
          }`,
        {
          variables: {
            product: {
              title: "EDIT_ME",
              status: "DRAFT"
            }
          },
          apiVersion: "2025-07"
        }
      );

      const productData = await productResponse.json();
      
      if (productData.data?.productCreate?.product) {
        const product = productData.data.productCreate.product;
        const productId = product.id;
        
        // Update MySQL with the product ID
        const updateResponse = await fetch('http://localhost:3000', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'mysql-command': 'UPDATE'
          },
          body: JSON.stringify({
            command: `UPDATE entry_sheet SET shopify_product_id = '${productId}' WHERE purchase_request_id = '${recordId}'`,
            purchase_request_id: recordId,
            updateData: { shopify_product_id: productId }
          })
        });

        const updateData = await updateResponse.json();
        
        return {
          success: true,
          message: 'Product created and linked successfully',
          productId: productId,
          productHandle: product.handle
        };
      } else {
        return {
          success: false,
          error: 'Failed to create product: ' + (productData.data?.productCreate?.userErrors?.[0]?.message || 'Unknown error')
        };
      }
    } catch (error) {
      console.error('Error creating product:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }
  
  if (actionType === 'addNewEntry') {
    try {
      // Insert new entry into MySQL database
      const insertResponse = await fetch('http://localhost:3000', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'mysql-command': 'INSERT'
        },
        body: JSON.stringify({
          command: 'INSERT INTO entry_sheet (customer_id) VALUES (0)',
          action: 'insert'
        })
      });

      const insertData = await insertResponse.json();
      
      return {
        success: true,
        message: 'New entry added successfully',
        data: insertData,
        shouldReload: true
      };
    } catch (error) {
      console.error('Error adding new entry:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }
  
  if (actionType === 'updateRecord') {
    try {
      // Get the update data from form
      const updateData = JSON.parse(formData.get('updateData'));
      const recordId = formData.get('recordId');
      
      // Construct UPDATE SQL command with proper escaping
      const updateFields = Object.keys(updateData)
        .map(field => {
          const value = updateData[field];
          // Basic SQL escaping - replace single quotes with double single quotes
          const escapedValue = String(value).replace(/'/g, "''");
          return `${field} = '${escapedValue}'`;
        })
        .join(', ');
      
      const sqlCommand = `UPDATE entry_sheet SET ${updateFields} WHERE purchase_request_id = '${recordId}'`;
      
      // Try different approaches to handle Unicode characters
      let response;
      
      try {
        // Method 3: Send in request body (final fallback)
        response = await fetch('http://localhost:3000', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'mysql-command': 'UPDATE'
          },
          body: JSON.stringify({
            command: sqlCommand,
            purchase_request_id: recordId,
            updateData: updateData
          })
        });
      }
      catch (error) {
        console.log('Error fetching MySQL with UPDATE:', error);
      }

      const responseData = await response.json();
      
      console.log('Update successful, response:', responseData);
      
      return { 
        success: true, 
        message: 'Record updated successfully',
        data: responseData 
      };
    } catch (error) {
      console.error('Error updating record:', error);
      return { 
        success: false, 
        error: error.message 
      };
    }
  }
  
  return null;
};

// Referral source options
const REFERRAL_SOURCE_OPTIONS = [
  { label: 'コメ兵WEB', value: 'コメ兵WEB' },
  { label: 'コメ兵セルフ', value: 'コメ兵セルフ' },
  { label: 'ベルメゾン17', value: 'ベルメゾン17' },
  { label: 'ベルメゾン18', value: 'ベルメゾン18' },
  { label: 'セレクトスクエア', value: 'セレクトスクエア' },
  { label: 'リロクラブ', value: 'リロクラブ' },
  { label: 'ゆうパック', value: 'ゆうパック' },
  { label: '楽天', value: '楽天' },
  { label: 'UM現金', value: 'UM現金' },
  { label: 'UM振込', value: 'UM振込' }
];

export default function Index() {
  const fetcher = useFetcher();
  const shopify = useAppBridge();
  const loaderData = useLoaderData();
  
  // Modal and editing state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [editFormData, setEditFormData] = useState({});
  const [originalFormData, setOriginalFormData] = useState({}); // Store original values for comparison
  
  // Customer selector state
  const [customerQuery, setCustomerQuery] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerSaved, setCustomerSaved] = useState(false);
  
  // Product creation state
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);
  
  // Add new entry state
  const [isAddingEntry, setIsAddingEntry] = useState(false);
//  const isLoading =
//    ["loading", "submitting"].includes(fetcher.state) &&
//    fetcher.formMethod === "POST";
//  const productId = fetcher.data?.product?.id.replace(
//    "gid://shopify/Product/",
//    "",
//  );

  // useEffect(() => {
  //   if (productId) {
  //     shopify.toast.show("Product created");
  //   }
  // }, [productId, shopify]);

  // Extract and display the MySQL response data in console.log
  useEffect(() => {
    if (loaderData?.mysqlData?.result?.data) {
      console.log('MySQL Data Response:', loaderData.mysqlData.result.data);
      console.log('Number of records:', loaderData.mysqlData.result.data.length);
    }
    if (loaderData?.error) {
      console.error('MySQL Data Error:', loaderData.error);
    }
  }, [loaderData]);
  
  // Customer helper functions
  const getFilteredCustomers = () => {
    if (!loaderData?.customers) return [];
    
    return loaderData.customers.filter(({ node: customer }) =>
      customer.displayName?.toLowerCase().includes(customerQuery.toLowerCase()) ||
      customer.defaultEmailAddress?.emailAddress?.toLowerCase().includes(customerQuery.toLowerCase()) ||
      customer.defaultPhoneNumber?.phoneNumber?.includes(customerQuery)
    );
  };

  const getCustomerById = (customerId) => {
    if (!loaderData?.customers || !customerId) return null;
    const customerEdge = loaderData.customers.find(({ node }) => node.id === customerId);
    return customerEdge?.node || null;
  };

  const openCustomerInAdmin = (customerId) => {
    if (!customerId) return;
    const numericId = customerId.replace('gid://shopify/Customer/', '');
    const customerUrl = `shopify:admin/customers/${numericId}`;
    window.open(customerUrl, '_blank');
  };

  const openProductInAdmin = (productId) => {
    if (!productId) return;
    const numericId = productId.replace('gid://shopify/Product/', '');
    const productUrl = `shopify:admin/products/${numericId}`;
    window.open(productUrl, '_blank');
  };
  
  // Handle action responses (for save operations)
  useEffect(() => {
    if (fetcher.data && fetcher.state === 'idle') {
      if (fetcher.data.success) {
        shopify.toast.show(fetcher.data.message || 'Operation completed successfully');
        console.log('Action response:', fetcher.data);
        
        // Handle product creation specifically
        if (fetcher.data.productId) {
          // Update the form data to reflect the new product ID
          handleFormChange('shopify_product_id', fetcher.data.productId);
          
          // Open the product in Shopify Admin
          setTimeout(() => {
            openProductInAdmin(fetcher.data.productId);
          }, 500); // Small delay to ensure the toast shows first
          
          setIsCreatingProduct(false);
        }
        
        // Handle new entry creation specifically
        if (fetcher.data.shouldReload) {
          setIsAddingEntry(false);
          // Reload the page to show the new entry
          setTimeout(() => {
            window.location.reload();
          }, 1000); // Small delay to show the success toast first
        }
        
        // Optionally reload the page data to show updated values
        // window.location.reload(); // Uncomment if you want to refresh the data
      } else if (fetcher.data.error) {
        shopify.toast.show(`Error: ${fetcher.data.error}`, { isError: true });
        console.error('Action error:', fetcher.data.error);
        setIsCreatingProduct(false);
        setIsAddingEntry(false);
      }
    }
  }, [fetcher.data, fetcher.state, shopify]);
  
  // Modal and editing functions
  const openEditModal = (record) => {
    setSelectedRecord(record);
    // Initialize form data with all fields except the non-editable ones
    const editableData = { ...record };
    delete editableData.purchase_request_id;
    delete editableData.created_at;
    delete editableData.updated_at;
    
    setEditFormData(editableData);
    setOriginalFormData({ ...editableData }); // Store a copy of original values
    
    // Initialize customer selector
    const currentCustomer = getCustomerById(record.shopify_customer_id);
    setSelectedCustomer(currentCustomer);
    setCustomerQuery(currentCustomer?.displayName || '');
    
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setSelectedRecord(null);
    setEditFormData({});
    setOriginalFormData({});
    setSelectedCustomer(null);
    setCustomerQuery('');
    setCustomerSaved(false);
    setIsCreatingProduct(false);
  };

  const handleFormChange = (field, value) => {
    setEditFormData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const handleCustomerSelect = (customerId) => {
    const customer = getCustomerById(customerId);
    setSelectedCustomer(customer);
    setCustomerQuery(customer?.displayName || '');
    
    // Update the form data with the selected customer ID
    handleFormChange('shopify_customer_id', customerId);
    
    // Immediately update MySQL with the selected customer
    updateCustomerInMySQL(customerId);
  };

  const updateCustomerInMySQL = async (customerId) => {
    if (!selectedRecord?.purchase_request_id) return;
    
    try {
      // Create form data for immediate customer update
      const formData = new FormData();
      formData.append('actionType', 'updateRecord');
      formData.append('updateData', JSON.stringify({ shopify_customer_id: customerId }));
      formData.append('recordId', selectedRecord.purchase_request_id);
      
      // Submit the update
      fetcher.submit(formData, { method: 'POST' });
      
      // Show feedback
      const customerName = getCustomerById(customerId)?.displayName || 'Customer';
      shopify.toast.show(`✅ Customer "${customerName}" linked successfully`);
      setCustomerSaved(true);
      
    } catch (error) {
      console.error('Error updating customer in MySQL:', error);
      shopify.toast.show('Error linking customer', { isError: true });
      setCustomerSaved(false);
    }
  };

  const createAndLinkProduct = async () => {
    if (!selectedRecord?.purchase_request_id) return;
    
    setIsCreatingProduct(true);
    
    try {
      // Create form data for product creation
      const formData = new FormData();
      formData.append('actionType', 'createProduct');
      formData.append('recordId', selectedRecord.purchase_request_id);
      
      // Submit the product creation
      fetcher.submit(formData, { method: 'POST' });
      
    } catch (error) {
      console.error('Error creating product:', error);
      shopify.toast.show('Error creating product', { isError: true });
      setIsCreatingProduct(false);
    }
  };

  const addNewEntry = async () => {
    setIsAddingEntry(true);
    
    try {
      // Create form data for new entry
      const formData = new FormData();
      formData.append('actionType', 'addNewEntry');
      
      // Submit the new entry creation
      fetcher.submit(formData, { method: 'POST' });
      
    } catch (error) {
      console.error('Error adding new entry:', error);
      shopify.toast.show('Error adding new entry', { isError: true });
      setIsAddingEntry(false);
    }
  };

  const getChangedFields = () => {
    const changedFields = {};
    
    // Compare current form data with original form data
    Object.keys(editFormData).forEach(field => {
      const currentValue = editFormData[field];
      const originalValue = originalFormData[field];
      
      // Convert both to strings for comparison (handles null/undefined cases)
      const currentStr = currentValue == null ? '' : String(currentValue);
      const originalStr = originalValue == null ? '' : String(originalValue);
      
      if (currentStr !== originalStr) {
        changedFields[field] = currentValue;
      }
    });
    
    return changedFields;
  };

  const handleSave = () => {
    const changedFields = getChangedFields();
    
    console.log('Original data:', originalFormData);
    console.log('Current data:', editFormData);
    console.log('Changed fields only:', changedFields);
    
    // Only proceed if there are actual changes
    if (Object.keys(changedFields).length === 0) {
      shopify.toast.show("No changes detected");
      closeModal();
      return;
    }
    
    // Submit only the changed fields to the action
    const formData = new FormData();
    formData.append('actionType', 'updateRecord');
    formData.append('updateData', JSON.stringify(changedFields)); // Only changed fields
    formData.append('recordId', selectedRecord.purchase_request_id);
    
    fetcher.submit(formData, { method: 'POST' });
    closeModal();
  };

  const generateProduct = () => fetcher.submit({}, { method: "POST" });

  return (
    <Page>
      <TitleBar title="[Demo] Purchase Entry Management">
      </TitleBar>
      <BlockStack gap="500">
        <Layout>
          <Layout.Section>
            <Card>
              <BlockStack gap="500">
                
                {/* MySQL Data Display Section */}
                {loaderData?.mysqlData?.result?.data && Array.isArray(loaderData.mysqlData.result.data) && (
                  <BlockStack gap="200">
                    <InlineStack align="space-between" blockAlign="center">
                      <div>
                        <Text as="h3" variant="headingMd">
                          Entry Sheet Data
                        </Text>
                        <Text as="p" variant="bodyMd">
                          Data from entry_sheet table ({loaderData.mysqlData.result.data.length} records):
                        </Text>
                      </div>
                      <Button 
                        onClick={addNewEntry}
                        loading={isAddingEntry}
                        tone="success"
                      >
                        {isAddingEntry ? 'Adding...' : 'Add New Entry'}
                      </Button>
                    </InlineStack>
                    <Text as="p" variant="bodyMd" tone="subdued">
                      💡 Click on any row to edit the record
                    </Text>
                    <Box
                      padding="400"
                      background="bg-surface-active"
                      borderWidth="025"
                      borderRadius="200"
                      borderColor="border"
                      overflowX="scroll"
                    >
                      {loaderData.mysqlData.result.data.length > 0 ? (
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                          <thead>
                            <tr style={{ borderBottom: '1px solid #ddd' }}>
                              {Object.keys(loaderData.mysqlData.result.data[0]).map((key) => (
                                <th key={key} style={{ padding: '8px', textAlign: 'left', fontWeight: 'bold' }}>
                                  {key}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {loaderData.mysqlData.result.data.map((row, index) => (
                              <tr 
                                key={index} 
                                style={{ 
                                  borderBottom: '1px solid #eee',
                                  cursor: 'pointer',
                                  transition: 'background-color 0.2s'
                                }}
                                onMouseOver={(e) => e.target.parentElement.style.backgroundColor = '#f6f6f7'}
                                onMouseOut={(e) => e.target.parentElement.style.backgroundColor = 'transparent'}
                                onClick={() => openEditModal(row)}
                              >
                                {Object.values(row).map((value, cellIndex) => (
                                  <td key={cellIndex} style={{ padding: '8px' }}>
                                    {value !== null ? String(value) : 'NULL'}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <Text as="p" variant="bodyMd">No data available</Text>
                      )}
                    </Box>
                  </BlockStack>
                )}

                {/* Error Display */}
                {loaderData?.error && (
                  <BlockStack gap="200">
                    <Text as="h3" variant="headingMd" tone="critical">
                      Error Loading Data
                    </Text>
                    <Box
                      padding="400"
                      background="bg-surface-critical"
                      borderWidth="025"
                      borderRadius="200"
                      borderColor="border-critical"
                    >
                      <Text as="p" variant="bodyMd" tone="critical">
                        {loaderData.error}
                      </Text>
                    </Box>
                  </BlockStack>
                )}
              </BlockStack>
            </Card>
          </Layout.Section>
          <Layout.Section variant="oneThird">
            <BlockStack gap="500">
              <Card>
                <BlockStack gap="200">
                  <Text as="h2" variant="headingMd">
                    Next steps
                  </Text>
                  <List>
                    <List.Item>
                      Build an{" "}
                      <Link
                        url="https://shopify.dev/docs/apps/getting-started/build-app-example"
                        target="_blank"
                        removeUnderline
                      >
                        {" "}
                        example app
                      </Link>{" "}
                      to get started
                    </List.Item>
                    <List.Item>
                      Explore Shopify’s API with{" "}
                      <Link
                        url="https://shopify.dev/docs/apps/tools/graphiql-admin-api"
                        target="_blank"
                        removeUnderline
                      >
                        GraphiQL
                      </Link>
                    </List.Item>
                  </List>
                </BlockStack>
              </Card>
            </BlockStack>
          </Layout.Section>
        </Layout>
      </BlockStack>

      {/* Edit Record Modal */}
      <Modal
        open={isModalOpen}
        onClose={closeModal}
        title="Edit Record"
        primaryAction={{
          content: 'Save Changes',
          onAction: handleSave,
          loading: fetcher.state === 'submitting',
        }}
        secondaryActions={[
          {
            content: 'Cancel',
            onAction: closeModal,
          },
        ]}
      >
        <Modal.Section>
          {selectedRecord && (
            <FormLayout>
              <Text as="h3" variant="headingMd">
                Editing Record (ID: {selectedRecord.purchase_request_id || 'N/A'})
              </Text>
              <Text as="p" variant="bodyMd" tone="subdued">
                Non-editable fields: purchase_request_id, created_at, updated_at
              </Text>
              
              {(() => {
                const changedFields = getChangedFields();
                const changeCount = Object.keys(changedFields).length;
                return changeCount > 0 ? (
                  <Text as="p" variant="bodyMd" tone="success">
                    ✅ {changeCount} field{changeCount !== 1 ? 's' : ''} modified: {Object.keys(changedFields).join(', ')}
                  </Text>
                ) : (
                  <Text as="p" variant="bodyMd" tone="subdued">
                    No changes made yet
                  </Text>
                );
              })()}
              
              {Object.keys(editFormData).map((field) => {
                const currentValue = editFormData[field] || '';
                const originalValue = originalFormData[field] || '';
                const isChanged = String(currentValue) !== String(originalValue);
                
                // Special handling for referral_source field
                if (field === 'referral_source') {
                  return (
                    <Select
                      key={field}
                      label={`Referral Source${isChanged ? ' *' : ''}`}
                      options={[
                        { label: 'Select referral source...', value: '' },
                        ...REFERRAL_SOURCE_OPTIONS
                      ]}
                      value={currentValue || ''}
                      onChange={(value) => handleFormChange(field, value)}
                      tone={isChanged ? 'magic' : undefined}
                      helpText={isChanged ? `Original: "${originalValue || 'None'}"` : undefined}
                    />
                  );
                }
                
                // Special handling for shopify_product_id field
                if (field === 'shopify_product_id') {
                  return (
                    <div key={field}>
                      <Text as="label" variant="bodyMd">
                        Shopify Product{isChanged ? ' *' : ''}
                      </Text>
                      <BlockStack gap="200">
                        {currentValue ? (
                          <BlockStack gap="100">
                            <Text variant="bodyMd" as="p">
                              <strong>Product ID:</strong> {currentValue}
                            </Text>
                            <Button
                              size="small"
                              onClick={() => openProductInAdmin(currentValue)}
                              icon={ExternalIcon}
                            >
                              Open in Shopify Admin
                            </Button>
                            {isChanged && (
                              <Text variant="bodySm" as="p" tone="success">
                                Original: {originalValue || 'None'}
                              </Text>
                            )}
                          </BlockStack>
                        ) : (
                          <Button
                            onClick={createAndLinkProduct}
                            loading={isCreatingProduct}
                            tone="success"
                          >
                            {isCreatingProduct ? 'Creating Product...' : 'Add Product'}
                          </Button>
                        )}
                      </BlockStack>
                    </div>
                  );
                }
                
                // Special handling for shopify_customer_id field
                if (field === 'shopify_customer_id') {
                  const filteredCustomers = getFilteredCustomers();
                  
                  return (
                    <div key={field}>
                      <Text as="label" variant="bodyMd">
                        Shopify Customer{isChanged ? ' *' : ''}
                      </Text>
                      <BlockStack gap="200">
                        <Combobox
                          activator={
                            <Combobox.TextField
                              prefix={<Icon source={SearchIcon} />}
                              onChange={setCustomerQuery}
                              label=""
                              labelHidden
                              value={customerQuery}
                              placeholder="Search customers..."
                              autoComplete="off"
                            />
                          }
                        >
                          {filteredCustomers.length > 0 ? (
                            <Listbox onSelect={handleCustomerSelect}>
                              {filteredCustomers.map(({ node: customer }) => (
                                <Listbox.Option
                                  key={customer.id}
                                  value={customer.id}
                                  selected={customer.id === currentValue}
                                >
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div>
                                      <Text variant="bodyMd" as="p">
                                        {customer.displayName}
                                      </Text>
                                      {customer.defaultEmailAddress?.emailAddress && (
                                        <Text variant="bodySm" as="p" tone="subdued">
                                          {customer.defaultEmailAddress.emailAddress}
                                        </Text>
                                      )}
                                    </div>
                                  </div>
                                </Listbox.Option>
                              ))}
                            </Listbox>
                          ) : (
                            <Combobox.EmptyState>
                              <p>No customers found</p>
                            </Combobox.EmptyState>
                          )}
                        </Combobox>
                        
                        {selectedCustomer && (
                          <BlockStack gap="100">
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <Text variant="bodyMd" as="p">
                                <strong>Selected:</strong> {selectedCustomer.displayName}
                              </Text>
                              {customerSaved && (
                                <Text variant="bodySm" as="p" tone="success">
                                  ✅ Saved to MySQL
                                </Text>
                              )}
                            </div>
                            {selectedCustomer.defaultEmailAddress?.emailAddress && (
                              <Text variant="bodySm" as="p" tone="subdued">
                                {selectedCustomer.defaultEmailAddress.emailAddress}
                              </Text>
                            )}
                            <Button
                              size="small"
                              onClick={() => openCustomerInAdmin(selectedCustomer.id)}
                              icon={ExternalIcon}
                            >
                              Open in Shopify Admin
                            </Button>
                          </BlockStack>
                        )}
                        
                        {isChanged && (
                          <Text variant="bodySm" as="p" tone="success">
                            Original: {getCustomerById(originalValue)?.displayName || originalValue || 'None'}
                          </Text>
                        )}
                      </BlockStack>
                    </div>
                  );
                }
                
                // Regular text field for other fields
                return (
                  <TextField
                    key={field}
                    label={`${field.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}${isChanged ? ' *' : ''}`}
                    value={currentValue}
                    onChange={(value) => handleFormChange(field, value)}
                    autoComplete="off"
                    tone={isChanged ? 'magic' : undefined}
                    helpText={isChanged ? `Original: "${originalValue}"` : undefined}
                  />
                );
              })}
              
              {/* Show non-editable fields for reference */}
              <BlockStack gap="200">
                <Text as="h4" variant="headingMd">
                  Read-only fields:
                </Text>
                {selectedRecord.purchase_request_id && (
                  <Text as="p" variant="bodyMd">
                    <strong>Purchase Request ID:</strong> {selectedRecord.purchase_request_id}
                  </Text>
                )}
                {selectedRecord.created_at && (
                  <Text as="p" variant="bodyMd">
                    <strong>Created At:</strong> {selectedRecord.created_at}
                  </Text>
                )}
                {selectedRecord.updated_at && (
                  <Text as="p" variant="bodyMd">
                    <strong>Updated At:</strong> {selectedRecord.updated_at}
                  </Text>
                )}
              </BlockStack>
            </FormLayout>
          )}
        </Modal.Section>
      </Modal>
    </Page>
  );
}
